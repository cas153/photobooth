/** Typed client for the photobooth server API. */

import type {
  BackgroundItem,
  EmailQueueEntry,
  EventMeta,
  PublicConfig,
  StickerPack,
  StoredPhoto,
} from '@photobooth/shared';

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body.message ?? body.error ?? message;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getConfig: () => fetch('/api/config').then((r) => json<PublicConfig>(r)),

  getBackgrounds: () => fetch('/api/backgrounds').then((r) => json<BackgroundItem[]>(r)),

  getStickerPacks: () => fetch('/api/stickers').then((r) => json<StickerPack[]>(r)),

  /** Upload a captured photo (JPEG blob). Returns stored metadata + delete token. */
  async uploadPhoto(
    blob: Blob,
    meta: { sessionId: string; seq: number; camera: string; cameraId: string },
  ): Promise<{ photo: StoredPhoto; duplicate: boolean; deleteToken: string }> {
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
    return json(res);
  },

  /** Ask the server to email a stored photo to the guest. */
  async emailPhoto(photoId: string, email: string): Promise<{ queued: boolean; delivered: boolean; status: string; reason?: string }> {
    const res = await fetch(`/api/photos/${photoId}/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return json(res);
  },

  /** Guest-side delete of their own photo (uses the upload-time token). */
  async deletePhoto(photoId: string, deleteToken: string): Promise<void> {
    const res = await fetch(`/api/photos/${photoId}`, {
      method: 'DELETE',
      headers: { 'x-delete-token': deleteToken },
    });
    await json(res);
  },

  // ---- Admin ----

  /** Headers for admin calls. No Content-Type unless a JSON body follows. */
  adminHeaders(code: string): HeadersInit {
    return { 'x-admin-code': code };
  },

  async adminVerify(code: string): Promise<boolean> {
    const res = await fetch('/api/admin/verify', { method: 'POST', headers: this.adminHeaders(code) });
    return res.ok;
  },

  async adminUpdateConfig(code: string, patch: Record<string, unknown>): Promise<PublicConfig> {
    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: { ...this.adminHeaders(code), 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return json(res);
  },

  async adminSetCode(code: string, newCode: string): Promise<void> {
    const res = await fetch('/api/admin/code', {
      method: 'POST',
      headers: { ...this.adminHeaders(code), 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: newCode }),
    });
    await json(res);
  },

  adminListPhotos: (code: string) =>
    fetch('/api/admin/photos', { headers: { 'x-admin-code': code } }).then((r) => json<StoredPhoto[]>(r)),

  adminDeletePhoto: async (code: string, id: string): Promise<void> => {
    const res = await fetch(`/api/admin/photos/${id}`, {
      method: 'DELETE',
      headers: { 'x-admin-code': code },
    });
    await json(res);
  },

  adminEmailQueue: (code: string) =>
    fetch('/api/admin/email-queue', { headers: { 'x-admin-code': code } }).then((r) => json<EmailQueueEntry[]>(r)),

  adminFlushEmails: async (code: string): Promise<{ flushed: number }> => {
    const res = await fetch('/api/admin/email-queue/flush', {
      method: 'POST',
      headers: { 'x-admin-code': code },
    });
    return json(res);
  },

  adminImmichStatus: (code: string) =>
    fetch('/api/admin/immich/status', { headers: { 'x-admin-code': code } }).then((r) =>
      json<{ ok: boolean; version?: string; message?: string; configured: boolean; albumId: string }>(r),
    ),

  adminExportImmich: async (code: string): Promise<{ uploaded: number; duplicates: number; failed: unknown[]; albumAdded: number }> => {
    const res = await fetch('/api/admin/immich/export', {
      method: 'POST',
      headers: { 'x-admin-code': code },
    });
    return json(res);
  },

  // ---- Events ----
  // Each event is an isolated booth setup (its own config + photo library).
  // These use explicit headers (not this.adminHeaders) because arrow-function
  // object properties don't get the object as `this`.

  adminListEvents: (code: string) =>
    fetch('/api/admin/events', { headers: { 'x-admin-code': code } }).then((r) => json<EventMeta[]>(r)),

  adminCreateEvent: async (
    code: string,
    name: string,
  ): Promise<{ event: EventMeta; config: PublicConfig }> => {
    const res = await fetch('/api/admin/events', {
      method: 'POST',
      headers: { 'x-admin-code': code, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return json(res);
  },

  adminActivateEvent: async (code: string, id: string): Promise<{ ok: boolean; config: PublicConfig }> => {
    const res = await fetch(`/api/admin/events/${id}/activate`, {
      method: 'POST',
      headers: { 'x-admin-code': code },
    });
    return json(res);
  },

  adminDeleteEvent: async (
    code: string,
    id: string,
  ): Promise<{ ok: boolean; activeId?: string; config?: PublicConfig }> => {
    const res = await fetch(`/api/admin/events/${id}`, {
      method: 'DELETE',
      headers: { 'x-admin-code': code },
    });
    return json(res);
  },
};