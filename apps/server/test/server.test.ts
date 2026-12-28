import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { ConfigStore, hashAdminCode, verifyAdminCode } from '../src/config.js';
import { EmailQueue } from '../src/email-queue.js';
import { PhotoStore } from '../src/store.js';
import { ContentCatalog } from '../src/catalog.js';
import { ImmichClient, exportToImmich } from '../src/immich.js';
import { buildApp } from '../src/app.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'photobooth-test-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('ConfigStore', () => {
  it('creates default config with seeded admin code hash', () => {
    const store = new ConfigStore(dir, '0000');
    const cfg = store.get();
    expect(cfg.title).toBe('Photobooth');
    expect(cfg.adminCodeHash).toBe(hashAdminCode('0000'));
    expect(verifyAdminCode('0000', cfg.adminCodeHash)).toBe(true);
    expect(verifyAdminCode('9999', cfg.adminCodeHash)).toBe(false);
    expect(existsSync(join(dir, 'config.json'))).toBe(true);
    // Look settings default (admin visual editor controls these globally).
    expect(cfg.behavior.brightness).toBe(0);
    expect(cfg.behavior.chromaSoftness).toBe(0.15);
    expect(cfg.behavior.aiEdgeSharpness).toBe(50);
    expect(cfg.behavior.aiEdgeStrength).toBe(70);
  });

  it('migrates configs written before the look settings existed', () => {
    // Simulate an old config.json missing chromaSoftness/brightness.
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ title: 'Old Event', behavior: { chromaKeyColor: '#00b140', chromaTolerance: 0.4 } }),
    );
    const store = new ConfigStore(dir);
    expect(store.get().title).toBe('Old Event');
    expect(store.get().behavior.brightness).toBe(0); // filled from defaults
    expect(store.get().behavior.chromaSoftness).toBe(0.15);
    expect(store.get().behavior.chromaTolerance).toBe(0.4); // kept from file
    expect(store.get().behavior.aiEdgeSharpness).toBe(50); // filled from defaults
    expect(store.get().behavior.aiEdgeStrength).toBe(70);
  });

  it('persists and reloads across instances', () => {
    const store = new ConfigStore(dir, '1234');
    store.update({ title: 'Party Booth', behavior: { ...store.get().behavior, countdownSeconds: 5 } });
    const reloaded = new ConfigStore(dir);
    expect(reloaded.get().title).toBe('Party Booth');
    expect(reloaded.get().behavior.countdownSeconds).toBe(5);
  });

  it('ignores unknown keys and never clobbers hash via mergeConfig', () => {
    const store = new ConfigStore(dir, '0000');
    const hashBefore = store.get().adminCodeHash;
    store.update({ bogusKey: 'x' } as never);
    expect(store.get().adminCodeHash).toBe(hashBefore);
  });
});

describe('EmailQueue', () => {
  it('enqueues durably and dedupes by (photoId,email)', () => {
    const q = new EmailQueue(dir);
    const e1 = q.enqueue('p1', '/photos/p1.jpg', 'Guest@Example.com');
    const e2 = q.enqueue('p1', '/photos/p1.jpg', 'guest@example.com');
    expect(e1.id).toBe(e2.id);
    expect(q.list()).toHaveLength(1);
    expect(readFileSync(q.path(), 'utf8')).toContain('guest@example.com');
  });

  it('reloads entries from disk (crash safety)', () => {
    const q1 = new EmailQueue(dir);
    q1.enqueue('p1', '/photos/p1.jpg', 'a@b.co');
    const q2 = new EmailQueue(dir);
    expect(q2.list()).toHaveLength(1);
    expect(q2.pending()).toHaveLength(1);
  });

  it('marks status transitions', () => {
    const q = new EmailQueue(dir);
    const e = q.enqueue('p1', '/photos/p1.jpg', 'a@b.co');
    q.mark(e.id, 'sending');
    expect(q.list()[0].attempts).toBe(1);
    q.mark(e.id, 'failed', 'smtp down');
    expect(q.list()[0].status).toBe('failed');
    expect(q.list()[0].lastError).toBe('smtp down');
    expect(q.pending()).toHaveLength(1);
    q.mark(e.id, 'sent');
    expect(q.pending()).toHaveLength(0);
  });
});

describe('PhotoStore', () => {
  const jpeg = Buffer.from('ffd8ffe000104a46494600', 'hex'); // not a real jpeg, fine for store logic

  it('saves, lists, dedupes by sha256, updates meta, removes', () => {
    const store = new PhotoStore(dir);
    const input = { buffer: jpeg, mime: 'image/jpeg' as const, sessionId: 's1', seq: 0, cameraLabel: 'Test Cam', cameraId: 'cam1' };
    const first = store.save(input);
    expect(first.duplicate).toBe(false);
    expect(existsSync(join(store.directory(), first.photo.file.split('/').pop()!))).toBe(true);

    const dup = store.save(input);
    expect(dup.duplicate).toBe(true);
    expect(dup.photo.id).toBe(first.photo.id);
    expect(store.list()).toHaveLength(1);

    store.updateMeta(first.photo.id, { immichAssetId: 'asset-1' });
    expect(store.get(first.photo.id)!.immichAssetId).toBe('asset-1');

    expect(store.remove(first.photo.id)).toBe(true);
    expect(store.list()).toHaveLength(0);
    expect(store.remove('nope')).toBe(false);
  });

  it('persists index across instances', () => {
    const store = new PhotoStore(dir);
    store.save({ buffer: jpeg, mime: 'image/jpeg', sessionId: 's1', seq: 1, cameraLabel: 'C', cameraId: '' });
    const reloaded = new PhotoStore(dir);
    expect(reloaded.list()).toHaveLength(1);
  });
});

describe('ContentCatalog', () => {
  it('lists backgrounds and sticker packs from disk', () => {
    mkdirSync(join(dir, 'backgrounds'), { recursive: true });
    mkdirSync(join(dir, 'stickers', 'fun'), { recursive: true });
    mkdirSync(join(dir, 'stickers', 'empty-pack'), { recursive: true });
    writeFileSync(join(dir, 'backgrounds', 'sunset.png'), 'x');
    writeFileSync(join(dir, 'stickers', 'fun', 'sunglasses.svg'), '<svg/>');
    writeFileSync(join(dir, 'stickers', 'fun', 'hat.png'), 'x');

    const catalog = new ContentCatalog(join(dir, 'backgrounds'), join(dir, 'stickers'));
    const bgs = catalog.backgrounds();
    expect(bgs).toHaveLength(1);
    expect(bgs[0].url).toBe('/backgrounds/sunset.png');

    const packs = catalog.stickerPacks();
    expect(packs).toHaveLength(1); // empty-pack filtered out
    expect(packs[0].stickers).toHaveLength(2);
  });
});

describe('ImmichClient + exportToImmich', () => {
  function mockFetch(routes: { method: string; urlPart: string; status?: number; body?: unknown; capture?: unknown[] }) {
    const capture = routes.capture ?? [];
    const fn = async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      capture.push({ url: u, method: init?.method ?? 'GET', body: init?.body });
      if (u.includes(routes.urlPart)) {
        return new Response(JSON.stringify(routes.body ?? { status: 'created', id: 'asset-' + capture.length }), {
          status: routes.status ?? (init?.method === 'POST' ? 201 : 200),
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    };
    return fn as unknown as typeof fetch;
  }

  it('uploads a photo and records the asset id', async () => {
    const store = new PhotoStore(dir);
    const { photo } = store.save({
      buffer: Buffer.from('fakejpeg'),
      mime: 'image/jpeg',
      sessionId: 's',
      seq: 0,
      cameraLabel: 'C',
      cameraId: '',
    });
    const fetchImpl = mockFetch({ method: 'POST', urlPart: '/api/assets', status: 201, body: { status: 'created', id: 'imm-1' } });
    const client = new ImmichClient({ enabled: true, baseUrl: 'http://immich.test', albumId: '' }, 'key', store.directory(), fetchImpl);
    expect(client.enabled).toBe(true);

    const result = await exportToImmich(client, store.list(), (id, patch) => store.updateMeta(id, patch));
    expect(result.uploaded).toBe(1);
    expect(store.get(photo.id)!.immichAssetId).toBe('imm-1');

    // Second run is a no-op (already exported)
    const second = await exportToImmich(client, store.list(), () => {});
    expect(second.uploaded).toBe(0);
    expect(second.duplicates).toBe(0);
  });

  it('adds fresh uploads to the album in one batch call', async () => {
    const store = new PhotoStore(dir);
    store.save({ buffer: Buffer.from('a'), mime: 'image/jpeg', sessionId: 's', seq: 0, cameraLabel: 'C', cameraId: '' });
    store.save({ buffer: Buffer.from('b'), mime: 'image/png', sessionId: 's', seq: 1, cameraLabel: 'C', cameraId: '' });
    const capture: { url: string; method: string; body?: unknown }[] = [];
    let n = 0;
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      capture.push({ url: u, method: init?.method ?? 'GET', body: init?.body });
      if (u.includes('/api/assets') && init?.method === 'POST') {
        return new Response(JSON.stringify({ status: 'created', id: `imm-${++n}` }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/albums/')) {
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;
    const client = new ImmichClient({ enabled: true, baseUrl: 'http://immich.test/', albumId: 'album-9' }, 'key', store.directory(), fetchImpl);

    const result = await exportToImmich(client, store.list(), (id, patch) => store.updateMeta(id, patch));
    expect(result.uploaded).toBe(2);
    expect(result.albumAdded).toBe(2);
    const albumCall = capture.find((c) => c.url.includes('/api/albums/album-9/assets'));
    expect(albumCall?.method).toBe('PUT');
    const ids = JSON.parse(String(albumCall?.body)).ids as string[];
    expect(ids).toHaveLength(2);
  });

  it('reports failures without crashing the batch', async () => {
    const store = new PhotoStore(dir);
    store.save({ buffer: Buffer.from('a'), mime: 'image/jpeg', sessionId: 's', seq: 0, cameraLabel: 'C', cameraId: '' });
    const fetchImpl = mockFetch({ method: 'POST', urlPart: '/api/assets', status: 500 });
    const client = new ImmichClient({ enabled: true, baseUrl: 'http://immich.test', albumId: '' }, 'key', store.directory(), fetchImpl);
    const result = await exportToImmich(client, store.list(), () => {});
    expect(result.failed).toHaveLength(1);
    expect(result.uploaded).toBe(0);
  });
});

describe('HTTP API (app.inject)', () => {
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let services: Awaited<ReturnType<typeof buildApp>>['services'];

  beforeEach(async () => {
    const built = await buildApp({
      dataDir: dir,
      backgroundsDir: join(dir, 'backgrounds'),
      stickersDir: join(dir, 'stickers'),
      webDistDir: join(dir, 'no-dist'),
      adminCodeSeed: '0000',
    });
    app = built.app;
    services = built.services;
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('health + public config never leak the admin hash', async () => {
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    const cfg = await app.inject({ method: 'GET', url: '/api/config' });
    expect(cfg.statusCode).toBe(200);
    const body = cfg.json();
    expect(body.title).toBe('Photobooth');
    expect(body.adminCodeHash).toBeUndefined();
    expect(cfg.body).not.toContain(services.config.get().adminCodeHash);
  });

  it('stores a photo via binary POST and returns metadata', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=test-session&seq=0&camera=TestCam',
      headers: { 'content-type': 'image/jpeg' },
      payload: Buffer.from('fake-jpeg-bytes'),
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.photo.file).toMatch(/^\/photos\/p_.+\.jpg$/);
    expect(body.duplicate).toBe(false);
    expect(typeof body.deleteToken).toBe('string');
    expect(body.deleteToken.length).toBeGreaterThan(16);

    // duplicate upload → 200 + same id
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=test-session&seq=1',
      headers: { 'content-type': 'image/jpeg' },
      payload: Buffer.from('fake-jpeg-bytes'),
    });
    expect(res2.statusCode).toBe(200);
    expect(res2.json().duplicate).toBe(true);
  });

  it('guest delete works with the token and is rejected without it', async () => {
    const up = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=del-test&seq=0',
      headers: { 'content-type': 'image/jpeg' },
      payload: Buffer.from('bytes-to-delete'),
    });
    const { photo, deleteToken } = up.json();

    // wrong token → 403, photo stays
    const bad = await app.inject({
      method: 'DELETE',
      url: `/api/photos/${photo.id}`,
      headers: { 'x-delete-token': 'wrong' },
    });
    expect(bad.statusCode).toBe(403);
    expect(services.photos.get(photo.id)).toBeDefined();

    // missing token → 403
    const none = await app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}` });
    expect(none.statusCode).toBe(403);

    // correct token → deleted
    const ok = await app.inject({
      method: 'DELETE',
      url: `/api/photos/${photo.id}`,
      headers: { 'x-delete-token': deleteToken },
    });
    expect(ok.statusCode).toBe(200);
    expect(services.photos.get(photo.id)).toBeUndefined();
  });

  it('rejects non-image bodies', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { 'content-type': 'text/plain' },
      payload: 'hello',
    });
    expect([400, 415]).toContain(res.statusCode);
  });

  it('queues email durably; invalid email is rejected', async () => {
    const up = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=s&seq=0',
      headers: { 'content-type': 'image/jpeg' },
      payload: Buffer.from('bytes-for-email-test'),
    });
    const photoId = up.json().photo.id;

    const bad = await app.inject({
      method: 'POST',
      url: `/api/photos/${photoId}/email`,
      payload: { email: 'not-an-email' },
    });
    expect(bad.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST',
      url: `/api/photos/${photoId}/email`,
      payload: { email: 'Guest@Party.Co' },
    });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.queued).toBe(true);
    // SMTP not configured in tests → not delivered, but persisted
    expect(body.delivered).toBe(false);
    expect(services.emails.list()).toHaveLength(1);
    expect(services.emails.list()[0].email).toBe('guest@party.co');
    expect(existsSync(services.emails.path())).toBe(true);
  });

  it('admin routes require the code; config updates work with it', async () => {
    const denied = await app.inject({ method: 'PUT', url: '/api/admin/config', payload: { title: 'X' } });
    expect(denied.statusCode).toBe(401);

    const ok = await app.inject({
      method: 'PUT',
      url: '/api/admin/config',
      headers: { 'x-admin-code': '0000' },
      payload: { title: 'New Title', theme: { primary: '#ff0000', accent: '#00ff00', menuBackground: 'x' } },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().title).toBe('New Title');
    expect(ok.json().theme.primary).toBe('#ff0000');
    // persisted
    expect(basename(services.config.path())).toBe('config.json');
    const reloaded = new ConfigStore(dir);
    expect(reloaded.get().title).toBe('New Title');
  });

  it('admin cannot overwrite the hash through the config route', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/admin/config',
      headers: { 'x-admin-code': '0000' },
      payload: { adminCodeHash: 'hacker' },
    });
    expect(res.statusCode).toBe(200);
    expect(services.config.get().adminCodeHash).toBe(hashAdminCode('0000'));
  });

  it('lists backgrounds and stickers publicly', async () => {
    mkdirSync(join(dir, 'backgrounds'), { recursive: true });
    writeFileSync(join(dir, 'backgrounds', 'gold.png'), 'x');
    const res = await app.inject({ method: 'GET', url: '/api/backgrounds' });
    expect(res.statusCode).toBe(200);
    expect(res.json()[0].id).toBe('gold');
  });

  it('photo email route 404s for unknown photo', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/photos/does-not-exist/email',
      payload: { email: 'a@b.co' },
    });
    expect(res.statusCode).toBe(404);
  });
});