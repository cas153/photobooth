import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { eventIdFromRequest } from '../lib/request-event.js';
import type { EventRuntime } from '../modules/runtime.js';

/** Dependencies required by the static content and SPA route module. */
export interface StaticRouteDeps {
  runtime: EventRuntime;
  backgroundsDir: string;
  stickersDir: string;
  themesDir?: string;
  webDistDir: string;
}

/**
 * Static content mounts: backgrounds/, stickers/, the built SPA shell, and
 * per-request photo files from the user-selected event's directory (a static
 * mount can't follow event switches, so /photos/:file resolves per request).
 */
export function registerStaticRoutes(app: FastifyInstance, deps: StaticRouteDeps): void {
  const { runtime, backgroundsDir, stickersDir, themesDir, webDistDir } = deps;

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

  void mountStatic(backgroundsDir, '/backgrounds/', '1h');
  void mountStatic(stickersDir, '/stickers/', '1h');
  if (themesDir && existsSync(themesDir)) {
    void mountStatic(themesDir, '/themes/', '1h');
  }

  void app.get<{ Params: { file: string } }>('/photos/:file', async (req, reply) => {
    const file = req.params.file;
    if (!/^[\w.-]+$/.test(file) || file.includes('..')) {
      return reply.code(400).send({ error: 'invalid file name' });
    }
    const filePath = join(runtime.forEvent(eventIdFromRequest(req)).photos.directory(), file);
    if (!existsSync(filePath)) return reply.code(404).send({ error: 'photo not found' });
    const type = file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    return reply.type(type).header('Cache-Control', 'no-cache').send(readFileSync(filePath));
  });

  if (existsSync(webDistDir)) {
    void mountStatic(webDistDir, '/', undefined, ['index.html']);
  } else {
    app.get('/', async (_req, reply) =>
      reply.type('text/html').send('<h1>BoothStack Server</h1><p>Web bundle not built yet — run <code>npm run build</code> or use the Vite dev server.</p>'),
    );
  }
}
