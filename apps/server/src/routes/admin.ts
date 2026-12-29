import type { FastifyInstance } from 'fastify';
import {
  toPublicConfig,
  type AdminCodeRequest,
  type EmailFlushResult,
  type ImmichExportResult,
  type ImmichStatusResult,
} from '@photobooth/shared';
import { eventIdFromRequest } from '../lib/request-event.js';
import { exportToImmich } from '../modules/immich.js';
import type { EventRuntime } from '../modules/runtime.js';

export interface AdminRouteDeps {
  runtime: EventRuntime;
}

/**
 * Admin API (protected by the global x-admin-code hook): config edits, admin
 * code, photo library, email queue, and Immich export. All data routes resolve
 * the user-selected event through `runtime.forEvent(eventId)`.
 */
export function registerAdminRoutes(app: FastifyInstance, deps: AdminRouteDeps): void {
  const { runtime } = deps;

  app.post('/api/admin/verify', async (_req, reply) => ({ ok: true }));

  app.put<{ Body: Record<string, unknown> }>('/api/admin/config', async (req, reply) => {
    const body = req.body ?? {};
    // Never let the client rewrite the hash directly; use the dedicated route.
    delete body.adminCodeHash;
    const svc = runtime.forEvent(eventIdFromRequest(req));
    const next = svc.config.update(body as never);
    return toPublicConfig(next);
  });

  app.post<{ Body: AdminCodeRequest }>('/api/admin/code', async (req, reply) => {
    const code = req.body?.code;
    if (typeof code !== 'string' || code.length < 4 || code.length > 12 || !/^\d+$/.test(code)) {
      return reply.code(400).send({ error: 'code must be 4–12 digits' });
    }
    runtime.events.setAdminCode(code); // booth-global (state.json), not per-event
    return { ok: true };
  });

  app.get('/api/admin/photos', async (req) => runtime.forEvent(eventIdFromRequest(req)).photos.list());

  app.delete<{ Params: { id: string } }>('/api/admin/photos/:id', async (req, reply) => {
    const ok = runtime.forEvent(eventIdFromRequest(req)).photos.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'photo not found' });
    return { ok: true };
  });

  app.get('/api/admin/email-queue', async (req) => runtime.forEvent(eventIdFromRequest(req)).emails.list());

  app.post('/api/admin/email-queue/flush', async (req) => {
    const eventId = eventIdFromRequest(req);
    const svc = runtime.forEvent(eventId);
    const results: EmailFlushResult['results'] = [];
    for (const entry of svc.emails.pending()) {
      svc.emails.mark(entry.id, 'sending');
      const fresh = svc.emails.list().find((e) => e.id === entry.id) ?? entry;
      const result = await runtime.syncSmtp(eventId).deliver(fresh);
      svc.emails.mark(entry.id, result.ok ? 'sent' : 'failed', result.reason);
      results.push({ id: entry.id, ok: result.ok, reason: result.reason });
    }
    const response: EmailFlushResult = { flushed: results.length, results };
    return response;
  });

  app.get('/api/admin/immich/status', async (req) => {
    const eventId = eventIdFromRequest(req);
    // Re-read config in case it changed since boot (env overrides applied).
    const client = runtime.syncImmich(eventId);
    const ping = await client.ping();
    const response: ImmichStatusResult = {
      ...ping,
      configured: client.enabled,
      albumId: runtime.immichConfig(eventId).albumId,
    };
    return response;
  });

  app.post('/api/admin/immich/export', async (req, reply) => {
    const eventId = eventIdFromRequest(req);
    const svc = runtime.forEvent(eventId);
    const client = runtime.syncImmich(eventId);
    if (!client.enabled) {
      return reply.code(400).send({ error: 'Immich not configured/enabled (set IMMICH_BASE_URL, IMMICH_API_KEY, and enable in settings)' });
    }
    const result: ImmichExportResult = await exportToImmich(
      client,
      svc.photos.list(),
      (id, patch) => svc.photos.updateMeta(id, patch),
    );
    return result;
  });
}
