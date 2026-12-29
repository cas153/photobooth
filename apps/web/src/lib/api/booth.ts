/** Guest-facing booth API: config, catalogs, upload, email, guest delete. */

import type {
  BackgroundItem,
  CollageTemplate,
  EmailPhotoResult,
  EventInfo,
  ImmichPhotoResult,
  PhotoUploadMeta,
  PhotoUploadResult,
  PublicConfig,
  StickerPack,
  ThemePack,
} from '@photobooth/shared';
import { getJson, parseJson } from './client';

export interface BoothApi {
  getConfig(): Promise<PublicConfig>;
  /** Current user's selected event identity (used by the phone QR link). */
  getEventInfo(): Promise<EventInfo>;
  getBackgrounds(): Promise<BackgroundItem[]>;
  getStickerPacks(): Promise<StickerPack[]>;
  /** All theme packs (backgrounds, frames, stickers, collage templates). */
  getThemes(): Promise<ThemePack[]>;
  /** All available collage templates across theme packs. */
  getCollages(): Promise<CollageTemplate[]>;
  /** Upload a captured photo (JPEG blob). Returns stored metadata + delete token. */
  uploadPhoto(blob: Blob, meta: PhotoUploadMeta): Promise<PhotoUploadResult>;
  /** Ask the server to email a stored photo to the guest. */
  emailPhoto(photoId: string, email: string): Promise<EmailPhotoResult>;
  /** Guest-side delete of their own photo (uses the upload-time token). */
  deletePhoto(photoId: string, deleteToken: string): Promise<void>;
  /** Upload a finalized photo to Immich (server skips when unavailable). */
  uploadPhotoToImmich(photoId: string): Promise<ImmichPhotoResult>;
}

export const boothApi: BoothApi = {
  getConfig: () => getJson<PublicConfig>('/api/config'),

  getEventInfo: () => getJson<EventInfo>('/api/event'),

  getBackgrounds: () => getJson<BackgroundItem[]>('/api/backgrounds'),

  getStickerPacks: () => getJson<StickerPack[]>('/api/stickers'),

  getThemes: () => getJson<ThemePack[]>('/api/themes'),

  getCollages: () => getJson<CollageTemplate[]>('/api/collages'),

  async uploadPhoto(blob, meta) {
    const q = new URLSearchParams({
      sessionId: meta.sessionId,
      seq: String(meta.seq),
      camera: meta.camera,
      cameraId: meta.cameraId,
    });
    const res = await fetch(`/api/photos?${q}`, {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'image/jpeg' },
      body: blob,
    });
    return parseJson<PhotoUploadResult>(res);
  },

  async emailPhoto(photoId, email) {
    const res = await fetch(`/api/photos/${photoId}/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return parseJson<EmailPhotoResult>(res);
  },

  async deletePhoto(photoId, deleteToken) {
    const res = await fetch(`/api/photos/${photoId}`, {
      method: 'DELETE',
      headers: { 'x-delete-token': deleteToken },
    });
    await parseJson<{ ok: boolean }>(res);
  },

  async uploadPhotoToImmich(photoId) {
    const res = await fetch(`/api/photos/${photoId}/immich`, { method: 'POST' });
    return parseJson<ImmichPhotoResult>(res);
  },
};
