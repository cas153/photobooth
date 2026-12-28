import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { toPublicConfig, type ImmichConfig, type PhotoMime } from '@photobooth/shared';
import { ConfigStore, verifyAdminCode } from './config.js';
import { EventStore } from './events.js';
import { PhotoStore } from './store.js';
import { EmailQueue } from './email-queue.js';
import { ContentCatalog } from './catalog.js';
import { ImmichClient, exportToImmich } from './immich.js';
import { SmtpSender, type SmtpEnv } from './smtp.js';

export interface AppOptions {
  dataDir: string;
  backgroundsDir: string;
  stickersDir: string;
  webDistDir: string;
  adminCodeSeed?: string;
  smtpEnv?: SmtpEnv;
  immichApiKey?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AppServices {
  /** Event registry + booth-global state (active event, admin code). */
  events: EventStore;
  /** Active event's stores — these rebind when the active event changes. */
  config: ConfigStore;
  photos: PhotoStore;
  emails: EmailQueue;
  catalog: ContentCatalog;
  immich: ImmichClient;
  smtp: SmtpSender;
}

export async function buildApp(opts: AppOptions): Promise<{ app: FastifyInstance; services: AppServices }> {
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });

  const events = new EventStore(opts.dataDir, opts.adminCodeSeed);
  const catalog = new ContentCatalog(opts.backgroundsDir, opts.stickersDir);

  // Env overrides for the Immich connection: a non-empty env value wins over
  // the stored config, so a .env / Docker environment can fully configure
  // export without touching the admin page. Unset/empty → config.json value.
  // Booth-global: the same override applies to every event.
  const immichConfig = (cfg: ImmichConfig): ImmichConfig => {
    const enabledEnv = process.env.IMMICH_ENABLED?.trim();
    return {
      enabled: enabledEnv ? /^(1|true|yes|on)$/i.test(enabledEnv) : cfg.enabled,
      baseUrl: process.env.IMMICH_BASE_URL || cfg.baseUrl,
      albumId: process.env.IMMICH_ALBUM_ID || cfg.albumId,
    };
  };

  // Per-event services bound to the ACTIVE event. Reassigned on event
  // switch/create/delete so every route (and the services handle) always
  // operates on the active event's data.
  let config: ConfigStore;
  let photos: PhotoStore;
  let emails: EmailQueue;
  let immich: ImmichClient;
  let smtp: SmtpSender;
  function bindActive(): void {
    const dir = events.eventDir(events.activeId());
    config = new ConfigStore(dir);
    photos = new PhotoStore(dir);
    emails = new EmailQueue(dir);
    immich = new ImmichClient(immichConfig(config.get().immich), opts.immichApiKey ?? '', photos.directory());
    smtp = new SmtpSender(config.get().smtp, opts.smtpEnv ?? {}, photos.directory());
  }
  bindActive();

  const services: AppServices = {
    events,
    get config() {
      return config;
    },
    get photos() {
      return photos;
    },
    get emails() {
      return emails;
    },
    catalog,
    get immich() {
      return immich;
    },
    get smtp() {
      return smtp;
    },
  };

  // Raw binary photo uploads (canvas.toBlob → fetch). Query params carry metadata.
  app.addContentTypeParser(
    ['image/jpeg', 'image/png'],
    { parseAs: 'buffer' },
    (_req, body: Buffer, done) => done(null, body),
  );

  // Tolerate empty bodies on JSON content-type (POST/PUT actions without
  // payloads, e.g. /api/admin/verify, /api/admin/immich/export).
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (_req, body: Buffer, done) => {
      if (body.length === 0) return done(null, {});
      try {
        done(null, JSON.parse(body.toString('utf8')));
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  // ---- Admin auth ---------------------------------------------------------
  function requireAdmin(req: { headers: Record<string, unknown> }): boolean {
    const code = req.headers['x-admin-code'];
    // Admin code is booth-global (data/state.json), shared across events.
    return typeof code === 'string' && verifyAdminCode(code, events.adminCodeHash());
  }

  app.addHook('preHandler', async (req, reply) => {
    if (req.url.startsWith('/api/admin/') && !requireAdmin(req)) {
      await reply.code(401).send({ error: 'unauthorized', message: 'valid x-admin-code header required' });
    }
  });

  // ---- Public API ---------------------------------------------------------
  app.get('/api/health', async () => ({ ok: true, ts: new Date().toISOString() }));

  app.get('/api/config', async () => toPublicConfig(config.get()));

  app.get('/api/backgrounds', async () => catalog.backgrounds());

  app.get('/api/stickers', async () => catalog.stickerPacks());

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

    const { photo, duplicate, deleteToken } = photos.save({ buffer: req.body, mime, sessionId, seq, cameraLabel, cameraId });
    // deleteToken lets the guest delete their own photo later without admin rights.
    return reply.code(duplicate ? 200 : 201).send({ photo, duplicate, deleteToken });
  });

  /** Guest-side delete: requires the delete token issued at upload time. */
  app.delete<{ Params: { id: string } }>('/api/photos/:id', async (req, reply) => {
    const token = req.headers['x-delete-token'];
    const photo = photos.get(req.params.id);
    if (!photo || typeof token !== 'string' || photo.deleteToken !== token) {
      return reply.code(403).send({ error: 'invalid or missing x-delete-token' });
    }
    photos.remove(photo.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { email?: string } }>(
    '/api/photos/:id/email',
    async (req, reply) => {
      const photo = photos.get(req.params.id);
      if (!photo) return reply.code(404).send({ error: 'photo not found' });
      const email = (req.body?.email ?? '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return reply.code(400).send({ error: 'invalid email address' });

      // Durable-first: persist the mapping before attempting delivery.
      const entry = emails.enqueue(photo.id, photo.file, email);
      const result = await smtp.deliver(entry);
      const updated = emails.mark(entry.id, result.ok ? 'sent' : 'queued', result.reason);
      return { queued: true, delivered: result.ok, status: updated?.status ?? 'queued', reason: result.reason };
    },
  );

  // ---- Admin API ----------------------------------------------------------
  app.post('/api/admin/verify', async (_req, reply) => ({ ok: true }));

  app.put<{ Body: Record<string, unknown> }>('/api/admin/config', async (req, reply) => {
    const body = req.body ?? {};
    // Never let the client rewrite the hash directly; use the dedicated route.
    delete body.adminCodeHash;
    const next = config.update(body as never);
    return toPublicConfig(next);
  });

  app.post<{ Body: { code: string } }>('/api/admin/code', async (req, reply) => {
    const code = req.body?.code;
    if (typeof code !== 'string' || code.length < 4 || code.length > 12 || !/^\d+$/.test(code)) {
      return reply.code(400).send({ error: 'code must be 4–12 digits' });
    }
    events.setAdminCode(code); // booth-global (state.json), not per-event
    return { ok: true };
  });

  // ---- Events (admin) ------------------------------------------------------
  // Each event is an isolated booth setup (config + photos + email queue).
  // Switching rebinds the active stores; create inherits the current settings.

  app.get('/api/admin/events', async () => events.list());

  app.post<{ Body: { name?: string } }>('/api/admin/events', async (req, reply) => {
    const name = (req.body?.name ?? '').trim().slice(0, 80) || 'New event';
    const event = events.create(name);
    bindActive(); // the new event is active now
    return reply.code(201).send({ event, config: toPublicConfig(config.get()) });
  });

  app.post<{ Params: { id: string } }>('/api/admin/events/:id/activate', async (req, reply) => {
    if (!events.activate(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    bindActive();
    return { ok: true, config: toPublicConfig(config.get()) };
  });

  app.delete<{ Params: { id: string } }>('/api/admin/events/:id', async (req, reply) => {
    if (events.count() <= 1) {
      return reply.code(400).send({ error: 'cannot delete the last event' });
    }
    const wasActive = events.activeId() === req.params.id;
    if (!events.remove(req.params.id)) {
      return reply.code(404).send({ error: 'event not found' });
    }
    if (wasActive) bindActive(); // active event changed
    return {
      ok: true,
      activeId: events.activeId(),
      ...(wasActive ? { config: toPublicConfig(config.get()) } : {}),
    };
  });

  // ---- Event short URLs (/e/<code>) ----------------------------------------
  // A tinyurl-style link per event: visiting it activates that event and loads
  // the booth, so a host can jump straight to an event (or share the link).
  // Public by design — it only selects which event the booth uses.
  app.get<{ Params: { code: string } }>('/e/:code', async (req, reply) => {
    const id = events.idForCode(req.params.code);
    if (!id) return reply.code(404).send({ error: 'unknown event link' });
    events.activate(id);
    bindActive();
    const shell = join(opts.webDistDir, 'index.html');
    if (!existsSync(shell)) {
      return reply
        .type('text/html')
        .send('<h1>Photobooth</h1><p>Web bundle not built yet — run <code>npm run build</code>.</p>');
    }
    return reply.type('text/html').header('Cache-Control', 'no-cache').send(readFileSync(shell));
  });

  app.get('/api/admin/photos', async () => photos.list());

  app.delete<{ Params: { id: string } }>('/api/admin/photos/:id', async (req, reply) => {
    const ok = photos.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'photo not found' });
    return { ok: true };
  });

  app.get('/api/admin/email-queue', async () => emails.list());

  app.post('/api/admin/email-queue/flush', async () => {
    const results: { id: string; ok: boolean; reason?: string }[] = [];
    for (const entry of emails.pending()) {
      emails.mark(entry.id, 'sending');
      const fresh = emails.list().find((e) => e.id === entry.id) ?? entry;
      const result = await smtp.deliver(fresh);
      emails.mark(entry.id, result.ok ? 'sent' : 'failed', result.reason);
      results.push({ id: entry.id, ok: result.ok, reason: result.reason });
    }
    return { flushed: results.length, results };
  });

  app.get('/api/admin/immich/status', async () => {
    // Re-read config in case it changed since boot (env overrides applied).
    const cfg = immichConfig(config.get().immich);
    immich.updateConfig(cfg);
    const ping = await immich.ping();
    return { ...ping, configured: immich.enabled, albumId: cfg.albumId };
  });

  app.post('/api/admin/immich/export', async (_req, reply) => {
    immich.updateConfig(immichConfig(config.get().immich));
    if (!immich.enabled) {
      return reply.code(400).send({ error: 'Immich not configured/enabled (set IMMICH_BASE_URL, IMMICH_API_KEY, and enable in settings)' });
    }
    const result = await exportToImmich(
      immich,
      photos.list(),
      (id, patch) => photos.updateMeta(id, patch),
    );
    return result;
  });

  // ---- Static content -----------------------------------------------------
  // Each @fastify/static registration must live in its own encapsulated
  // scope, otherwise reply decorators (sendFile) collide across mounts.
  const mountStatic = (root: string, prefix: string, maxAge?: string | number, index?: string[]) =>
    app.register(async (scope) => {
      await scope.register(fastifyStatic, {
        root,
        prefix,
        index: index ?? false,
        maxAge,
        setHeaders(reply, path) {
          // Never cache the SPA shell; hashed assets are fine.
          if (index && path.endsWith('index.html')) {
            reply.header('Cache-Control', 'no-cache');
          }
        },
      });
    });

  void mountStatic(opts.backgroundsDir, '/backgrounds/', '1h');
  void mountStatic(opts.stickersDir, '/stickers/', '1h');
  // Photos are served from the ACTIVE event's directory. A static mount can't
  // follow event switches, so resolve the file per-request instead.
  void app.get<{ Params: { file: string } }>('/photos/:file', async (req, reply) => {
    const file = req.params.file;
    if (!/^[\w.-]+$/.test(file) || file.includes('..')) {
      return reply.code(400).send({ error: 'invalid file name' });
    }
    const filePath = join(photos.directory(), file);
    if (!existsSync(filePath)) return reply.code(404).send({ error: 'photo not found' });
    const type = file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    return reply.type(type).header('Cache-Control', 'no-cache').send(readFileSync(filePath));
  });
  if (existsSync(opts.webDistDir)) {
    void mountStatic(opts.webDistDir, '/', undefined, ['index.html']);
  } else {
    app.get('/', async (_req, reply) =>
      reply.type('text/html').send('<h1>Photobooth server</h1><p>Web bundle not built yet — run <code>npm run build</code> or use the Vite dev server.</p>'),
    );
  }

  return { app, services };
}