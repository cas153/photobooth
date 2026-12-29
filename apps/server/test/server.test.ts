import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { ConfigStore } from '../src/modules/config.js';
import { hashAdminCode, verifyAdminCode } from '../src/modules/auth.js';
import { EventStore } from '../src/modules/events.js';
import { EmailQueue } from '../src/modules/email-queue.js';
import { PhotoStore } from '../src/modules/photos.js';
import { ContentCatalog } from '../src/modules/catalog.js';
import { ImmichClient, exportToImmich } from '../src/modules/immich.js';
import { buildApp } from '../src/app.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'photobooth-test-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('ConfigStore', () => {
  it('creates default config and persists it (admin code is booth-global now)', () => {
    const store = new ConfigStore(dir);
    const cfg = store.get();
    expect(cfg.title).toBe('Photobooth');
    expect(cfg.adminCodeHash).toBeUndefined(); // lives in data/state.json via EventStore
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
    const store = new ConfigStore(dir);
    store.update({ title: 'Party Booth', behavior: { ...store.get().behavior, countdownSeconds: 5 } });
    const reloaded = new ConfigStore(dir);
    expect(reloaded.get().title).toBe('Party Booth');
    expect(reloaded.get().behavior.countdownSeconds).toBe(5);
  });

  it('merges patches while preserving other fields', () => {
    const store = new ConfigStore(dir);
    store.update({ title: 'Updated' });
    expect(store.get().title).toBe('Updated');
    expect(store.get().behavior.brightness).toBe(0); // preserved from defaults
  });
});

describe('EventStore', () => {
  it('creates a first event + state.json on a fresh data dir', () => {
    const events = new EventStore(dir, '0000');
    expect(events.count()).toBe(1);
    const list = events.list();
    expect(list).toHaveLength(1);
    expect(list[0].active).toBe(true);
    expect(list[0].name).toBe('Photobooth'); // default title
    expect(events.activeId()).toBe(list[0].id);
    expect(existsSync(join(dir, 'state.json'))).toBe(true);
    expect(existsSync(join(events.eventDir(list[0].id), 'config.json'))).toBe(true);
    expect(events.adminCodeHash()).toBe(hashAdminCode('0000'));
  });

  it('migrates legacy config.json + photos into a first event', () => {
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ title: 'Legacy Party', adminCodeHash: hashAdminCode('9999'), behavior: { brightness: 42 } }),
    );
    mkdirSync(join(dir, 'photos'), { recursive: true });
    writeFileSync(join(dir, 'photos', 'index.json'), JSON.stringify([{ id: 'p1' }, { id: 'p2' }]));
    const events = new EventStore(dir);
    expect(events.count()).toBe(1);
    const ev = events.list()[0];
    expect(ev.name).toBe('Legacy Party');
    expect(ev.photoCount).toBe(2);
    expect(events.activeId()).toBe(ev.id);
    // Admin code moved to state.json; the legacy files are gone.
    expect(events.adminCodeHash()).toBe(hashAdminCode('9999'));
    expect(existsSync(join(dir, 'config.json'))).toBe(false);
    expect(existsSync(join(dir, 'photos'))).toBe(false);
    // The event's config kept the behavior and dropped the hash.
    const cfg = new ConfigStore(events.eventDir(ev.id)).get();
    expect(cfg.title).toBe('Legacy Party');
    expect(cfg.behavior.brightness).toBe(42);
    expect(cfg.adminCodeHash).toBeUndefined();
  });

  it('create inherits the active config, renames, and activates', () => {
    const events = new EventStore(dir, '0000');
    const first = events.list()[0];
    new ConfigStore(events.eventDir(first.id)).update({ title: 'First Event' });
    const created = events.create('Second Event');
    expect(created.name).toBe('Second Event');
    expect(created.active).toBe(true);
    expect(events.activeId()).toBe(created.id);
    expect(events.count()).toBe(2);
    const cfg = new ConfigStore(events.eventDir(created.id)).get();
    expect(cfg.title).toBe('Second Event');
    expect(events.list().map((e) => e.name).sort()).toEqual(['First Event', 'Second Event']);
  });

  it('activate switches; remove deletes but always keeps one event', () => {
    const events = new EventStore(dir, '0000');
    const a = events.list()[0];
    const b = events.create('B').id; // B is active now
    expect(events.activate(a.id)).toBe(true);
    expect(events.activeId()).toBe(a.id);
    expect(events.activate('nonexistent')).toBe(false);
    expect(events.remove(a.id)).toBe(true); // A was active → falls back to B
    expect(events.activeId()).toBe(b);
    expect(events.count()).toBe(1);
    expect(events.remove(b)).toBe(false); // last event cannot be deleted
    expect(events.count()).toBe(1);
  });

  it('setAdminCode updates the global hash and persists', () => {
    const events = new EventStore(dir, '0000');
    expect(events.adminCodeHash()).toBe(hashAdminCode('0000'));
    events.setAdminCode('4321');
    expect(verifyAdminCode('4321', events.adminCodeHash())).toBe(true);
    const reloaded = new EventStore(dir);
    expect(reloaded.adminCodeHash()).toBe(hashAdminCode('4321'));
  });

  it('assigns a unique 6-char code per event and resolves it', () => {
    const events = new EventStore(dir, '0000');
    const first = events.list()[0];
    expect(first.code).toMatch(/^[a-z0-9]{6}$/);
    const second = events.create('Second');
    expect(second.code).toMatch(/^[a-z0-9]{6}$/);
    expect(second.code).not.toBe(first.code);
    expect(events.idForCode(second.code)).toBe(second.id);
    expect(events.idForCode(first.code)).toBe(first.id);
    expect(events.idForCode('zzzzzz')).toBeNull(); // unused but well-formed
    expect(events.idForCode('AB12')).toBeNull(); // wrong format → null
  });

  it('backfills codes for events that predate short links', () => {
    const events = new EventStore(dir, '0000');
    const id = events.list()[0].id;
    rmSync(join(events.eventDir(id), 'meta.json')); // simulate a pre-feature event
    const reloaded = new EventStore(dir);
    const meta = reloaded.list().find((e) => e.id === id);
    expect(meta?.code).toMatch(/^[a-z0-9]{6}$/);
    expect(reloaded.idForCode(meta!.code)).toBe(id);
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
    expect(cfg.body).not.toContain(services.events.adminCodeHash());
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
    // persisted to the ACTIVE event's config.json
    expect(basename(services.config.path())).toBe('config.json');
    const reloaded = new ConfigStore(services.events.eventDir(services.events.activeId()));
    expect(reloaded.get().title).toBe('New Title');
  });

  it('admin cannot overwrite the global admin code through the config route', async () => {
    const hashBefore = services.events.adminCodeHash();
    const res = await app.inject({
      method: 'PUT',
      url: '/api/admin/config',
      headers: { 'x-admin-code': '0000' },
      payload: { adminCodeHash: 'hacker' },
    });
    expect(res.statusCode).toBe(200);
    // The route strips adminCodeHash; the booth-global code (state.json) is untouched.
    expect(services.config.get().adminCodeHash).toBeUndefined();
    expect(services.events.adminCodeHash()).toBe(hashBefore);
  });

  it('event routes require the admin code', async () => {
    const denied = await app.inject({ method: 'GET', url: '/api/admin/events' });
    expect(denied.statusCode).toBe(401);
  });

  it('event routes: list, create, activate, delete (admin)', async () => {
    const H = { 'x-admin-code': '0000' };
    type Ev = { id: string; name: string; active: boolean; photoCount: number };

    const list0 = await app.inject({ method: 'GET', url: '/api/admin/events', headers: H });
    expect(list0.statusCode).toBe(200);
    expect(list0.json() as Ev[]).toHaveLength(1);

    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/events',
      headers: { ...H, 'Content-Type': 'application/json' },
      payload: { name: 'Wedding' },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json() as { event: Ev; config: { title: string } };
    expect(createdBody.event.name).toBe('Wedding');
    expect(createdBody.config.title).toBe('Wedding'); // new event is active; its config is returned

    const list1 = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as Ev[];
    expect(list1).toHaveLength(2);
    const wedding = list1.find((e) => e.name === 'Wedding')!;
    expect(wedding.active).toBe(true);

    const first = list1.find((e) => e.name !== 'Wedding')!;
    const act = await app.inject({ method: 'POST', url: `/api/admin/events/${first.id}/activate`, headers: H });
    expect(act.statusCode).toBe(200);
    expect((act.json() as { config: { title: string } }).config.title).not.toBe('Wedding');

    const del = await app.inject({ method: 'DELETE', url: `/api/admin/events/${wedding.id}`, headers: H });
    expect(del.statusCode).toBe(200);
    const list2 = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as Ev[];
    expect(list2).toHaveLength(1);

    // The last event cannot be deleted.
    const delLast = await app.inject({ method: 'DELETE', url: `/api/admin/events/${list2[0].id}`, headers: H });
    expect(delLast.statusCode).toBe(400);
  });

  it('event short URL /e/<code> activates the event and serves the app', async () => {
    const H = { 'x-admin-code': '0000' };
    const list = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as {
      id: string;
      code: string;
    }[];
    const first = list[0];
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/events',
      headers: { ...H, 'Content-Type': 'application/json' },
      payload: { name: 'Second' },
    });
    const second = (created.json() as { event: { id: string } }).event;
    expect(services.events.activeId()).toBe(second.id); // create activates it

    // Visiting the first event's short URL makes it the active event.
    const res = await app.inject({ method: 'GET', url: `/e/${first.code}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(services.events.activeId()).toBe(first.id);
  });

  it('event short URL with an unknown code 404s', async () => {
    const res = await app.inject({ method: 'GET', url: '/e/zzzzzz' });
    expect(res.statusCode).toBe(404);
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