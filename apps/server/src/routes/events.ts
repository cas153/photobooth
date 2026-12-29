import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  toPublicConfig,
  type EventActivateResult,
  type EventCreateResult,
  type EventDeleteResult,
} from '@photobooth/shared';
import { eventIdFromRequest, setEventCookie } from '../lib/request-event.js';
import type { EventRuntime } from '../modules/runtime.js';

export interface EventRouteDeps {
  runtime: EventRuntime;
  webDistDir: string;
}

/**
 * Event management (admin) and tinyurl-style event links (/e/<code>).
 * The active event is per-user state: routes resolve the requesting user's
 * event from the `pb_event` cookie. Loading an event URL or switching events
 * only updates that user's cookie — it never mutates the server-wide default.
 */
export function registerEventRoutes(app: FastifyInstance, deps: EventRouteDeps): void {
  const { runtime, webDistDir } = deps;
  const events = runtime.events;

  app.get('/api/admin/events', async (req) => events.list(eventIdFromRequest(req)));

  app.post<{ Body: { name?: string } }>('/api/admin/events', async (req, reply) => {
    const name = (req.body?.name ?? '').trim().slice(0, 80) || 'New event';
    const baseId = eventIdFromRequest(req) ?? events.defaultId();
    const event = events.create(name, baseId);
    setEventCookie(reply, event.id);
    const response: EventCreateResult = {
      event,
      config: toPublicConfig(runtime.forEvent(event.id).config.get()),
    };
    return reply.code(201).send(response);
  });

  app.post<{ Params: { id: string } }>('/api/admin/events/:id/activate', async (req, reply) => {
    if (!events.has(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    setEventCookie(reply, req.params.id);
    const response: EventActivateResult = {
      ok: true,
      config: toPublicConfig(runtime.forEvent(req.params.id).config.get()),
    };
    return response;
  });

  app.delete<{ Params: { id: string } }>('/api/admin/events/:id', async (req, reply) => {
    if (events.count() <= 1) {
      return reply.code(400).send({ error: 'cannot delete the last event' });
    }
    const currentActive = eventIdFromRequest(req) ?? events.defaultId();
    const wasActive = currentActive === req.params.id;
    if (!events.remove(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    runtime.forget(req.params.id);
    const fallbackId = events.defaultId();
    if (wasActive) setEventCookie(reply, fallbackId);
    const response: EventDeleteResult = {
      ok: true,
      activeId: wasActive ? fallbackId : currentActive,
      ...(wasActive ? { config: toPublicConfig(runtime.forEvent(fallbackId).config.get()) } : {}),
    };
    return response;
  });

  // ---- Event short URLs (/e/<code>) ----------------------------------------
  // A tinyurl-style link per event: visiting it selects that event for the
  // current user (cookie) and loads the booth. Other users' selections and the
  // server-wide default event are untouched.
  app.get<{ Params: { code: string } }>('/e/:code', async (req, reply) => {
    const id = events.idForCode(req.params.code);
    if (!id) return reply.code(404).send({ error: 'unknown event link' });
    setEventCookie(reply, id);
    const shell = join(webDistDir, 'index.html');
    if (!existsSync(shell)) {
      return reply
        .type('text/html')
        .send('<h1>Photobooth</h1><p>Web bundle not built yet — run <code>npm run build</code>.</p>');
    }
    return reply.type('text/html').header('Cache-Control', 'no-cache').send(readFileSync(shell));
  });
}
