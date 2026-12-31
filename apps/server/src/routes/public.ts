import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import {
  isValidEmail,
  type EmailPhotoResult,
  type EventInfo,
  type ImmichPhotoResult,
  type PhotoMime,
  type PhotoUploadResult,
} from '@boothstack/shared';
import { eventIdFromRequest } from '../lib/request-event.js';
import type { ContentCatalog } from '../modules/catalog.js';
import { uploadPhotoToImmich } from '../modules/immich.js';
import type { EventRuntime } from '../modules/runtime.js';

/** Dependencies required by the guest-facing public API route module. */
export interface PublicRouteDeps {
  runtime: EventRuntime;
  catalog: ContentCatalog;
}

/**
 * Guest-facing API: health, public config, content catalogs, photo upload,
 * guest-side delete (delete token), and email delivery. Each handler resolves
 * the user-selected event's stores from the request cookie at request time.
 */
export function registerPublicRoutes(app: FastifyInstance, deps: PublicRouteDeps): void {
  const { runtime, catalog } = deps;

  app.get('/api/health', async () => ({ ok: true, ts: new Date().toISOString() }));

  app.get('/api/config', async (req) => runtime.publicConfig(eventIdFromRequest(req)));

  app.get('/api/event', async (req, reply) => {
    const svc = runtime.forEvent(eventIdFromRequest(req));
    const event = runtime.events.get(svc.eventId);
    if (!event) return reply.code(404).send({ error: 'event not found' });
    const info: EventInfo = {
      id: event.id,
      name: event.name,
      code: event.code,
      serverHostname: runtime.events.serverHostname(),
    };
    return info;
  });

  // `/api/backgrounds` is the glossary-approved legacy name for the Backdrop catalog.
  app.get('/api/backgrounds', async () => catalog.backdrops());

  app.get('/api/stickers', async () => catalog.stickerPacks());

  app.get('/api/themes', async () => catalog.themes());

  app.get('/api/photo-templates', async () => catalog.photoTemplates());

  // Legacy alias for clients written before Photo templates were renamed.
  app.get('/api/collages', async () => catalog.photoTemplates());

  app.post('/api/photos', async (req, reply) => {
    const ctype = req.headers['content-type'] ?? '';
    const mime: PhotoMime = ctype.includes('image/png') ? 'image/png' : 'image/jpeg';
    if (!['image/jpeg', 'image/png'].includes(mime) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
      return reply.code(400).send({ error: 'expected image/jpeg or image/png binary body' });
    }
    const q = req.query as Record<string, string | undefined>;
    const sessionId = q.sessionId && q.sessionId.length <= 64 ? q.sessionId : randomUUID();
    const seq = Math.max(0, Math.min(9999, Number.parseInt(q.seq ?? '0', 10) || 0));
    const cameraLabel = (q.camera ?? 'unknown').slice(0, 120);
    const cameraId = (q.cameraId ?? '').slice(0, 120);

    const svc = runtime.forEvent(eventIdFromRequest(req));
    const { photo, duplicate, deleteToken } = svc.photos.save({
      buffer: req.body,
      mime,
      sessionId,
      seq,
      cameraLabel,
      cameraId,
    });
    const result: PhotoUploadResult = { photo, duplicate, deleteToken };
    return reply.code(duplicate ? 200 : 201).send(result);
  });

  /** Finalize: upload one photo to Immich when configured (skipped otherwise). */
  app.post<{ Params: { id: string } }>('/api/photos/:id/immich', async (req, reply) => {
    const eventId = eventIdFromRequest(req);
    const svc = runtime.forEvent(eventId);
    const photo = svc.photos.get(req.params.id);
    if (!photo) return reply.code(404).send({ error: 'photo not found' });
    const client = runtime.syncImmich(eventId);
    const response: ImmichPhotoResult = await uploadPhotoToImmich(
      client,
      photo,
      (id, patch) => svc.photos.updateMeta(id, patch),
    );
    return response;
  });

  /** Guest-side delete: requires the delete token issued at upload time. */
  app.delete<{ Params: { id: string } }>('/api/photos/:id', async (req, reply) => {
    const token = req.headers['x-delete-token'];
    const svc = runtime.forEvent(eventIdFromRequest(req));
    const photo = svc.photos.get(req.params.id);
    if (!photo || typeof token !== 'string' || photo.deleteToken !== token) {
      return reply.code(403).send({ error: 'invalid or missing x-delete-token' });
    }
    svc.photos.remove(photo.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { email?: string } }>('/api/photos/:id/email', async (req, reply) => {
    const eventId = eventIdFromRequest(req);
    const svc = runtime.forEvent(eventId);
    const photo = svc.photos.get(req.params.id);
    if (!photo) return reply.code(404).send({ error: 'photo not found' });
    const email = (req.body?.email ?? '').trim().toLowerCase();
    if (!isValidEmail(email)) return reply.code(400).send({ error: 'invalid email address' });

    // Durable-first: persist the mapping before attempting delivery.
    const entry = svc.emails.enqueue(photo.id, photo.file, email);
    const result = await runtime.syncSmtp(eventId).deliver(entry);
    const updated = svc.emails.mark(entry.id, result.ok ? 'sent' : 'queued', result.reason);
    const response: EmailPhotoResult = {
      queued: true,
      delivered: result.ok,
      status: updated?.status ?? 'queued',
      reason: result.reason,
    };
    return response;
  });
}
