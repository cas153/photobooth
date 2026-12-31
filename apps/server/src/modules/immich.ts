import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ImmichConfig, ImmichPhotoResult, StoredPhoto } from '@boothstack/shared';

/** Input/output contract for an Immich-compatible upload client. */
export interface ImmichUploader {
  readonly enabled: boolean;
  upload(photo: StoredPhoto): Promise<{ assetId: string; duplicate: boolean }>;
  addToAlbum(assetIds: string[]): Promise<void>;
}

/**
 * Merge env-provided Immich connection settings over the stored config: a
 * non-empty env value wins for enabled/base URL, so a .env / Docker
 * environment can configure export without touching the admin page. Album ID
 * is always the event's own config value — it is never overridden by server
 * env, because each event exports to its own album.
 */
export function resolveImmichConfig(config: ImmichConfig, env: NodeJS.ProcessEnv = process.env): ImmichConfig {
  const enabledEnv = env.IMMICH_ENABLED?.trim();
  return {
    enabled: enabledEnv ? /^(1|true|yes|on)$/i.test(enabledEnv) : config.enabled,
    baseUrl: env.IMMICH_BASE_URL || config.baseUrl,
    albumId: config.albumId,
  };
}

/**
 * Immich REST client (see ADR 0004):
 *  - Upload:  POST {base}/api/assets   (multipart assetData, x-api-key)
 *             → 201 {status:"created", id} | 200 {status:"duplicate", id}
 *  - Album:   PUT {base}/api/albums/{albumId}/assets  {ids:[...]}
 *
 * The API key comes from env (IMMICH_API_KEY) and is never persisted.
 */
export class ImmichClient implements ImmichUploader {
  constructor(
    private config: ImmichConfig,
    private readonly apiKey: string,
    private readonly photosDir: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get enabled(): boolean {
    return this.config.enabled && Boolean(this.config.baseUrl) && Boolean(this.apiKey);
  }

  /** Refresh mutable config (admin edits at runtime) without rebuilding the client. */
  updateConfig(config: ImmichConfig): void {
    this.config = config;
  }

  private headers(): Record<string, string> {
    return { 'x-api-key': this.apiKey, Accept: 'application/json' };
  }

  async ping(): Promise<{ ok: boolean; version?: string; message?: string }> {
    if (!this.config.baseUrl) return { ok: false, message: 'No Immich base URL configured' };
    try {
      const res = await this.fetchImpl(`${this.config.baseUrl.replace(/\/$/, '')}/api/server/ping`, {
        headers: this.headers(),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const body = (await res.json()) as { res?: string; version?: string };
      return { ok: body.res === 'OK' || res.ok, version: body.version };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Upload one stored photo; returns the Immich asset id or throws. */
  async upload(photo: StoredPhoto): Promise<{ assetId: string; duplicate: boolean }> {
    const filePath = join(this.photosDir, photo.file.split('/').pop() ?? '');
    const buffer = readFileSync(filePath);
    const mime = photo.mime === 'image/png' ? 'image/png' : 'image/jpeg';
    const ext = mime === 'image/png' ? 'png' : 'jpg';

    const form = new FormData();
    form.append('assetData', new Blob([new Uint8Array(buffer)], { type: mime }), `${photo.id}.${ext}`);
    form.append('deviceAssetId', photo.id);
    form.append('deviceId', 'boothstack');
    form.append('fileCreatedAt', photo.capturedAt);
    form.append('fileModifiedAt', photo.capturedAt);

    const res = await this.fetchImpl(`${this.config.baseUrl.replace(/\/$/, '')}/api/assets`, {
      method: 'POST',
      headers: this.headers(),
      body: form,
    });
    if (!res.ok && res.status !== 200) {
      throw new Error(`Immich upload failed: HTTP ${res.status} ${await res.text()}`);
    }
    const body = (await res.json()) as { status?: string; id?: string };
    if (!body.id) throw new Error(`Immich upload response missing id: ${JSON.stringify(body)}`);
    return { assetId: body.id, duplicate: body.status === 'duplicate' };
  }

  /** Add uploaded asset ids to the configured album (no-op if unset). */
  async addToAlbum(assetIds: string[]): Promise<void> {
    if (!this.config.albumId || assetIds.length === 0) return;
    const res = await this.fetchImpl(
      `${this.config.baseUrl.replace(/\/$/, '')}/api/albums/${this.config.albumId}/assets`,
      {
        method: 'PUT',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: assetIds }),
      },
    );
    if (!res.ok) {
      throw new Error(`Immich album add failed: HTTP ${res.status} ${await res.text()}`);
    }
  }
}

/** Counts and failures from a bulk Immich export batch. */
export interface ExportResult {
  uploaded: number;
  duplicates: number;
  failed: { photoId: string; error: string }[];
  albumAdded: number;
}

/**
 * Idempotent bulk export: skips photos already carrying an immichAssetId,
 * uploads the rest, then adds everything fresh to the album in one call.
 *
 * Input: an uploader, the stored photos, and a metadata-update callback.
 * Output: per-batch counts + failures (one entry per failed photo).
 */
export async function exportToImmich(
  client: ImmichUploader,
  photos: StoredPhoto[],
  updateMeta: (id: string, patch: Partial<StoredPhoto>) => void,
): Promise<ExportResult> {
  const result: ExportResult = { uploaded: 0, duplicates: 0, failed: [], albumAdded: 0 };
  const freshIds: string[] = [];
  for (const photo of photos) {
    if (photo.immichAssetId) continue;
    try {
      const { assetId, duplicate } = await client.upload(photo);
      updateMeta(photo.id, { immichAssetId: assetId });
      freshIds.push(assetId);
      if (duplicate) result.duplicates += 1;
      else result.uploaded += 1;
    } catch (err) {
      result.failed.push({ photoId: photo.id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (freshIds.length > 0 && client.enabled) {
    try {
      await client.addToAlbum(freshIds);
      result.albumAdded = freshIds.length;
    } catch (err) {
      result.failed.push({ photoId: '(album)', error: err instanceof Error ? err.message : String(err) });
    }
  }
  return result;
}

/**
 * Upload one finalized photo to Immich when the client is enabled. Returns a
 * skipped result when Immich is unavailable so the guest flow can continue.
 */
export async function uploadPhotoToImmich(
  client: ImmichUploader,
  photo: StoredPhoto,
  updateMeta: (id: string, patch: Partial<StoredPhoto>) => void,
): Promise<ImmichPhotoResult> {
  if (!client.enabled) {
    return { uploaded: false, duplicate: false, skipped: true, albumAdded: false, reason: 'Immich not configured/enabled' };
  }
  if (photo.immichAssetId) {
    return { uploaded: false, duplicate: true, skipped: false, assetId: photo.immichAssetId, albumAdded: false };
  }
  try {
    const { assetId, duplicate } = await client.upload(photo);
    updateMeta(photo.id, { immichAssetId: assetId });
    let albumAdded = false;
    let reason: string | undefined;
    try {
      await client.addToAlbum([assetId]);
      albumAdded = true;
    } catch (err) {
      reason = err instanceof Error ? err.message : String(err);
    }
    return { uploaded: !duplicate, duplicate, skipped: false, assetId, albumAdded, reason };
  } catch (err) {
    return {
      uploaded: false,
      duplicate: false,
      skipped: false,
      albumAdded: false,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
