import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  toPublicConfig,
  type EventActivateResult,
  type EventCreateResult,
  type EventDeleteResult,
} from '@photobooth/shared';
import type { EventRuntime } from '../modules/runtime.js';

export interface EventRouteDeps {
  runtime: EventRuntime;
  webDistDir: string;
}

/**
 * Event management (admin) and tinyurl-style event links (/e/<code>).
 * Switching/creating/deleting an event rebinds the runtime so every other
 * route immediately operates on the active event's stores.
 */
export function registerEventRoutes(app: FastifyInstance, deps: EventRouteDeps): void {
  const { runtime, webDistDir } = deps;
  const events = runtime.events;

  app.get('/api/admin/events', async () => events.list());

  app.post<{ Body: { name?: string } }>('/api/admin/events', async (req, reply) => {
    const name = (req.body?.name ?? '').trim().slice(0, 80) || 'New event';
    const event = events.create(name);
    runtime.rebind(); // the new event is active now
    const response: EventCreateResult = { event, config: toPublicConfig(runtime.current.config.get()) };
    return reply.code(201).send(response);
  });

  app.post<{ Params: { id: string } }>('/api/admin/events/:id/activate', async (req, reply) => {
    if (!events.activate(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    runtime.rebind();
    const response: EventActivateResult = { ok: true, config: toPublicConfig(runtime.current.config.get()) };
    return response;
  });

  app.delete<{ Params: { id: string } }>('/api/admin/events/:id', async (req, reply) => {
    if (events.count() <= 1) {
      return reply.code(400).send({ error: 'cannot delete the last event' });
    }
    const wasActive = events.activeId() === req.params.id;
    if (!events.remove(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    if (wasActive) runtime.rebind(); // active event changed
    const response: EventDeleteResult = {
      ok: true,
      activeId: events.activeId(),
      ...(wasActive ? { config: toPublicConfig(runtime.current.config.get()) } : {}),
    };
    return response;
  });

  // ---- Event short URLs (/e/<code>) ----------------------------------------
  // A tinyurl-style link per event: visiting it activates that event and loads
  // the booth, so a host can jump straight to an event (or share the link).
  // Public by design — it only selects which event the booth uses.
  app.get<{ Params: { code: string } }>('/e/:code', async (req, reply) => {
    const id = events.idForCode(req.params.code);
    if (!id) return reply.code(404).send({ error: 'unknown event link' });
    events.activate(id);
    runtime.rebind();
    const shell = join(webDistDir, 'index.html');
    if (!existsSync(shell)) {
      return reply
        .type('text/html')
        .send('<h1>Photobooth</h1><p>Web bundle not built yet — run <code>npm run build</code>.</p>');
    }
    return reply.type('text/html').header('Cache-Control', 'no-cache').send(readFileSync(shell));
  });
}
