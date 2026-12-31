import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { PhotoMime, StoredPhoto } from '@boothstack/shared';
import { readJsonFile, writeJsonAtomic } from '../lib/json-file.js';

const INDEX_FILE = 'index.json';

/** Input for saving one captured photo to storage. */
export interface SavePhotoInput {
  buffer: Buffer;
  mime: PhotoMime;
  sessionId: string;
  seq: number;
  cameraLabel: string;
  cameraId: string;
}

/** Stored photo metadata plus the guest-facing delete token. */
export interface SavePhotoResult {
  photo: StoredPhoto;
  duplicate: boolean;
  /** Guest-facing deletion token (also returned for duplicates). */
  deleteToken: string;
}

/** Input/output contract for the photo storage module. */
export interface PhotoRepository {
  list(): StoredPhoto[];
  get(id: string): StoredPhoto | undefined;
  findBySha(sha256: string): StoredPhoto | undefined;
  save(input: SavePhotoInput): SavePhotoResult;
  updateMeta(id: string, patch: Partial<StoredPhoto>): StoredPhoto | undefined;
  remove(id: string): boolean;
  directory(): string;
}

/**
 * Filesystem photo store: data/photos/<id>.<ext> + index.json metadata.
 * Dedupes by sha256 so re-uploads of the same frame don't pile up.
 */
export class PhotoStore implements PhotoRepository {
  private readonly dir: string;
  private readonly indexFile: string;
  private index: StoredPhoto[];

  constructor(dataDir: string) {
    this.dir = resolve(dataDir, 'photos');
    this.indexFile = join(this.dir, INDEX_FILE);
    mkdirSync(this.dir, { recursive: true });
    this.index = readJsonFile<StoredPhoto[]>(this.indexFile, [], () =>
      console.error('[photos] corrupt index.json, starting empty'),
    );
  }

  private persist(): void {
    writeJsonAtomic(this.indexFile, this.index);
  }

  list(): StoredPhoto[] {
    return [...this.index].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  get(id: string): StoredPhoto | undefined {
    return this.index.find((p) => p.id === id);
  }

  findBySha(sha256: string): StoredPhoto | undefined {
    return this.index.find((p) => p.sha256 === sha256);
  }

  save(input: SavePhotoInput): SavePhotoResult {
    const sha256 = createHash('sha256').update(input.buffer).digest('hex');
    const existing = this.findBySha(sha256);
    if (existing) {
      // Duplicate frame: hand out a fresh token so the new caller can delete it.
      const token = randomBytes(16).toString('hex');
      existing.deleteToken = token;
      this.persist();
      return { photo: existing, duplicate: true, deleteToken: token };
    }
    const id = `p_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
    const ext = input.mime === 'image/png' ? 'png' : 'jpg';
    const file = `${id}.${ext}`;
    writeFileSync(join(this.dir, file), input.buffer);
    const deleteToken = randomBytes(16).toString('hex');
    const photo: StoredPhoto = {
      id,
      sessionId: input.sessionId,
      seq: input.seq,
      file: `/photos/${file}`,
      mime: input.mime,
      capturedAt: new Date().toISOString(),
      camera: {
        id: input.cameraId,
        kind: 'uvc',
        label: input.cameraLabel,
        capabilities: { preview: true, stills: true },
      },
      sha256,
      bytes: input.buffer.length,
      deleteToken,
    };
    this.index.push(photo);
    this.persist();
    return { photo, duplicate: false, deleteToken };
  }

  updateMeta(id: string, patch: Partial<StoredPhoto>): StoredPhoto | undefined {
    const photo = this.get(id);
    if (!photo) return undefined;
    Object.assign(photo, patch);
    this.persist();
    return photo;
  }

  remove(id: string): boolean {
    const photo = this.get(id);
    if (!photo) return false;
    const filePath = join(this.dir, photo.file.split('/').pop() ?? '');
    if (existsSync(filePath)) rmSync(filePath);
    this.index = this.index.filter((p) => p.id !== id);
    this.persist();
    return true;
  }

  directory(): string {
    return this.dir;
  }
}
