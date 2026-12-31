import Fastify, { type FastifyInstance } from 'fastify';
import { EventStore } from './modules/events.js';
import { ContentCatalog } from './modules/catalog.js';
import { EventRuntime } from './modules/runtime.js';
import { installAdminAuth } from './modules/auth.js';
import type { ConfigStore } from './modules/config.js';
import type { PhotoStore } from './modules/photos.js';
import type { EmailQueue } from './modules/email-queue.js';
import type { ImmichClient } from './modules/immich.js';
import type { SmtpSender, SmtpEnv } from './modules/smtp.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerEventRoutes } from './routes/events.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerStaticRoutes } from './routes/static.js';

/** Options for building a Booth Server application instance. */
export interface AppOptions {
  dataDir: string;
  backgroundsDir: string;
  stickersDir: string;
  themesDir?: string;
  webDistDir: string;
  adminCodeSeed?: string;
  smtpEnv?: SmtpEnv;
  immichApiKey?: string;
  /** Env source for Immich overrides (defaults to process.env). */
  env?: NodeJS.ProcessEnv;
}

/** Runtime services wired into the Booth Server application. */
export interface AppServices {
  /** Event registry + booth-global state (default event, admin code). */
  events: EventStore;
  /** Per-event runtime; routes resolve the user's event through it. */
  runtime: EventRuntime;
  /** Default event's stores — use `runtime.forEvent(id)` for per-user state. */
  config: ConfigStore;
  photos: PhotoStore;
  emails: EmailQueue;
  catalog: ContentCatalog;
  immich: ImmichClient;
  smtp: SmtpSender;
}

/**
 * Composition root: builds the runtime + Fastify instance, installs global
 * content-type parsers and the admin auth gate, then registers the public,
 * admin, event and static route modules. No route logic lives here.
 */
export async function buildApp(opts: AppOptions): Promise<{ app: FastifyInstance; services: AppServices }> {
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });

  const events = new EventStore(opts.dataDir, opts.adminCodeSeed);
  const catalog = new ContentCatalog(opts.backgroundsDir, opts.stickersDir, opts.themesDir);
  const runtime = new EventRuntime(events, {
    immichApiKey: opts.immichApiKey ?? '',
    smtpEnv: opts.smtpEnv ?? {},
    env: opts.env ?? process.env,
  });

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

  installAdminAuth(app, { hash: () => events.adminCodeHash() });

  registerPublicRoutes(app, { runtime, catalog });
  registerAdminRoutes(app, { runtime });
  registerEventRoutes(app, { runtime, webDistDir: opts.webDistDir });
  registerStaticRoutes(app, {
    runtime,
    backgroundsDir: opts.backgroundsDir,
    stickersDir: opts.stickersDir,
    themesDir: opts.themesDir,
    webDistDir: opts.webDistDir,
  });

  const services: AppServices = {
    events,
    runtime,
    catalog,
    get config() {
      return runtime.current.config;
    },
    get photos() {
      return runtime.current.photos;
    },
    get emails() {
      return runtime.current.emails;
    },
    get immich() {
      return runtime.current.immich;
    },
    get smtp() {
      return runtime.current.smtp;
    },
  };

  return { app, services };
}
