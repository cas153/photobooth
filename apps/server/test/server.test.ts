import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { ConfigStore } from '../src/modules/config.js';
import { hashAdminCode, verifyAdminCode } from '../src/modules/auth.js';
import { EventStore } from '../src/modules/events.js';
import { EmailQueue } from '../src/modules/email-queue.js';
import { PhotoStore } from '../src/modules/photos.js';
import { ContentCatalog } from '../src/modules/catalog.js';
import { ImmichClient, exportToImmich, uploadPhotoToImmich, resolveImmichConfig } from '../src/modules/immich.js';
import { buildApp } from '../src/app.js';

interface EventSummary {
  id: string;
  name: string;
  active: boolean;
  photoCount: number;
}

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
    expect(cfg.title).toBe('BoothStack');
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

  it('migrates legacy glossary config keys on load and writes the new keys on save', () => {
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({
        title: 'Legacy Terminology',
        behavior: {
          filtersEnabled: true,
          backgroundChangeAllowed: true,
          defaultBackgroundMode: 'chroma',
          defaultBackgroundId: 'party/balloon-wall',
        },
        camera: { colorFilter: 'sepia' },
        collage: { activeThemePackId: 'party', activeTemplateIds: ['party/two-up'] },
      }),
    );
    const store = new ConfigStore(dir);
    const cfg = store.get();
    expect(cfg.behavior.cameraEffectsEnabled).toBe(true);
    expect(cfg.behavior.backdropChangeAllowed).toBe(true);
    expect(cfg.behavior.defaultCutoutMode).toBe('chroma');
    expect(cfg.behavior.defaultBackdropId).toBe('party/balloon-wall');
    expect(cfg.camera.defaultCameraEffect).toBe('sepia');
    expect(cfg.photoTemplates.activeThemePackId).toBe('party');
    expect(cfg.photoTemplates.activeTemplateIds).toEqual(['party/two-up']);

    store.update({ title: 'Migrated' });
    const saved = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
    expect(saved.behavior.filtersEnabled).toBeUndefined();
    expect(saved.behavior.backgroundChangeAllowed).toBeUndefined();
    expect(saved.behavior.defaultBackgroundMode).toBeUndefined();
    expect(saved.behavior.defaultBackgroundId).toBeUndefined();
    expect(saved.camera.colorFilter).toBeUndefined();
    expect(saved.collage).toBeUndefined();
    expect(saved.camera.defaultCameraEffect).toBe('sepia');
    expect(saved.photoTemplates.activeThemePackId).toBe('party');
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
    expect(list[0].name).toBe('BoothStack'); // default title
    expect(events.defaultId()).toBe(list[0].id);
    expect(events.has(list[0].id)).toBe(true);
    expect(events.has('nope')).toBe(false);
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
    expect(events.defaultId()).toBe(ev.id);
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

  it('create inherits the default config, renames, and leaves the server default unchanged', () => {
    const events = new EventStore(dir, '0000');
    const first = events.list()[0];
    new ConfigStore(events.eventDir(first.id)).update({ title: 'First Event' });
    const created = events.create('Second Event');
    expect(created.name).toBe('Second Event');
    expect(created.active).toBe(true); // active for the requesting user
    expect(events.defaultId()).toBe(first.id); // server-wide default unchanged
    expect(events.count()).toBe(2);
    expect(events.has(created.id)).toBe(true);
    expect(events.has('nope')).toBe(false);
    const cfg = new ConfigStore(events.eventDir(created.id)).get();
    expect(cfg.title).toBe('Second Event');
    expect(events.list().map((e) => e.name).sort()).toEqual(['First Event', 'Second Event']);
    expect(events.list(first.id).find((e) => e.id === first.id)!.active).toBe(true);
    expect(events.list(first.id).find((e) => e.id === created.id)!.active).toBe(false);
    expect(events.list(created.id).find((e) => e.id === created.id)!.active).toBe(true);
  });

  it('remove deletes but always keeps one event; deleting the default falls back', () => {
    const events = new EventStore(dir, '0000');
    const a = events.list()[0];
    const b = events.create('B').id;
    expect(events.defaultId()).toBe(a.id); // create does not change the server default
    expect(events.remove(a.id)).toBe(true); // A was the default → falls back to B
    expect(events.defaultId()).toBe(b);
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

  it('backfills codes for events that predate short links', async () => {
    const events = new EventStore(dir, '0000');
    const id = events.list()[0].id;
    rmSync(join(events.eventDir(id), 'meta.json')); // simulate a pre-feature event
    const reloaded = new EventStore(dir);
    const meta = reloaded.list().find((e) => e.id === id);
    expect(meta?.code).toMatch(/^[a-z0-9]{6}$/);
    expect(reloaded.idForCode(meta!.code)).toBe(id);
  });

  it('does not inherit the base event Immich album id on create', () => {
    const events = new EventStore(dir, '0000');
    const first = events.list()[0];
    const firstConfig = new ConfigStore(events.eventDir(first.id));
    firstConfig.update({
      immich: { enabled: true, baseUrl: 'http://immich.test', albumId: 'album-first' },
    });

    const second = events.create('Second', first.id);
    const secondConfig = new ConfigStore(events.eventDir(second.id));
    expect(secondConfig.get().immich.albumId).toBe('');
    expect(secondConfig.get().immich.enabled).toBe(true);
    expect(secondConfig.get().immich.baseUrl).toBe('http://immich.test');
    expect(firstConfig.get().immich.albumId).toBe('album-first');
  });

  it('stores a booth-global server hostname', () => {
    const events = new EventStore(dir, '0000');
    expect(events.serverHostname()).toBe('');
    events.setServerHostname('booth.example.com');
    expect(events.serverHostname()).toBe('booth.example.com');
    const reloaded = new EventStore(dir);
    expect(reloaded.serverHostname()).toBe('booth.example.com');
  });

  it('stores booth-global camera settings and migrates from the default event', () => {
    const events = new EventStore(dir, '0000');
    const first = events.list()[0];
    const firstConfig = new ConfigStore(events.eventDir(first.id));
    firstConfig.update({ camera: { deviceId: 'cam-1', mirror: false, defaultCameraEffect: 'sepia' } });

    // Simulate an older state.json that has no camera field.
    const stateFile = join(dir, 'state.json');
    const state = JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
    delete state.camera;
    writeFileSync(stateFile, JSON.stringify(state));

    const reloaded = new EventStore(dir, '0000');
    expect(reloaded.camera().deviceId).toBe('cam-1');
    expect(reloaded.camera().mirror).toBe(false);
    expect(reloaded.camera().defaultCameraEffect).toBe('sepia');

    reloaded.setCamera({ mirror: true });
    expect(reloaded.camera().mirror).toBe(true);
    expect(reloaded.camera().deviceId).toBe('cam-1');
    const reloaded2 = new EventStore(dir);
    expect(reloaded2.camera().mirror).toBe(true);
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
    const bgs = catalog.backdrops();
    expect(bgs).toHaveLength(1);
    expect(bgs[0].url).toBe('/backgrounds/sunset.png');

    const packs = catalog.stickerPacks();
    expect(packs).toHaveLength(1); // empty-pack filtered out
    expect(packs[0].stickers).toHaveLength(2);
  });

  it('loads theme packs with resolved asset and collage URLs', () => {
    const themesDir = join(dir, 'themes');
    mkdirSync(join(themesDir, 'wedding', 'backdrops'), { recursive: true });
    mkdirSync(join(themesDir, 'wedding', 'frames'), { recursive: true });
    mkdirSync(join(themesDir, 'wedding', 'photo-templates'), { recursive: true });
    writeFileSync(join(themesDir, 'wedding', 'backdrops', 'bg.svg'), '<svg/>');
    writeFileSync(join(themesDir, 'wedding', 'frames', 'frame.svg'), '<svg/>');
    writeFileSync(
      join(themesDir, 'wedding', 'theme.json'),
      JSON.stringify({
        id: 'wedding',
        name: 'Wedding',
        description: 'Soft florals',
        version: '1.0.0',
        backdrops: [{ id: 'bg', name: 'Backdrop', file: 'backdrops/bg.svg' }],
        frames: [{ id: 'frame', name: 'Frame', file: 'frames/frame.svg' }],
        photoTemplates: ['photo-templates/classic-3.json'],
      }),
    );
    writeFileSync(
      join(themesDir, 'wedding', 'photo-templates', 'classic-3.json'),
      JSON.stringify({
        id: 'wedding-classic-3',
        name: 'Classic 3',
        description: 'Three photos',
        backdrop: { id: 'bg', file: 'backdrops/bg.svg', width: 1200, height: 1800 },
        photos: [
          { x1: 0, y1: 0, x2: 600, y2: 900 },
          { x1: 600, y1: 0, x2: 1200, y2: 900 },
          { x1: 0, y1: 900, x2: 1200, y2: 1800 },
        ],
        foregrounds: [{ id: 'frame', file: 'frames/frame.svg', x1: 0, y1: 0, x2: 1200, y2: 1800 }],
      }),
    );
    // Sticker packs live in the top-level stickers directory, independent of themes.
    mkdirSync(join(dir, 'stickers', 'fun'), { recursive: true });
    writeFileSync(join(dir, 'stickers', 'fun', 'star.svg'), '<svg/>');

    const catalog = new ContentCatalog(join(dir, 'backgrounds'), join(dir, 'stickers'), themesDir);
    const themes = catalog.themes();
    expect(themes).toHaveLength(1);
    expect(themes[0].id).toBe('wedding');
    expect(themes[0].backdrops[0].url).toBe('/themes/wedding/backdrops/bg.svg');
    expect(themes[0].frames[0].url).toBe('/themes/wedding/frames/frame.svg');
    expect(themes[0].photoTemplates).toHaveLength(1);
    expect(themes[0].photoTemplates[0].backdrop.url).toBe('/themes/wedding/backdrops/bg.svg');
    expect(themes[0].photoTemplates[0].foregrounds[0].url).toBe('/themes/wedding/frames/frame.svg');
    expect(themes[0].photoTemplates[0].packId).toBe('wedding');

    // Theme backdrops take precedence over legacy flat backgrounds; sticker packs
    // are read from stickers/ regardless of themes.
    expect(catalog.backdrops()[0].id).toBe('wedding/bg');
    expect(catalog.stickerPacks()[0].id).toBe('fun');
    expect(catalog.photoTemplates()).toHaveLength(1);
  });

  it('skips invalid Photo templates and keeps valid ones', () => {
    const themesDir = join(dir, 'themes');
    mkdirSync(join(themesDir, 'party', 'backdrops'), { recursive: true });
    mkdirSync(join(themesDir, 'party', 'photo-templates'), { recursive: true });
    writeFileSync(join(themesDir, 'party', 'backdrops', 'bg.svg'), '<svg/>');
    writeFileSync(
      join(themesDir, 'party', 'theme.json'),
      JSON.stringify({
        id: 'party',
        name: 'Party',
        backdrops: [{ id: 'bg', name: 'Backdrop', file: 'backdrops/bg.svg' }],
        photoTemplates: ['photo-templates/ok.json', 'photo-templates/bad.json'],
      }),
    );
    const bg = { id: 'bg', file: 'backdrops/bg.svg', width: 1200, height: 1800 };
    writeFileSync(
      join(themesDir, 'party', 'photo-templates', 'ok.json'),
      JSON.stringify({
        id: 'party-ok',
        name: 'Party OK',
        backdrop: bg,
        photos: [
          { x1: 0, y1: 0, x2: 600, y2: 900 },
          { x1: 600, y1: 0, x2: 1200, y2: 900 },
        ],
        foregrounds: [],
      }),
    );
    writeFileSync(
      join(themesDir, 'party', 'photo-templates', 'bad.json'),
      JSON.stringify({
        id: 'party-bad',
        name: 'Party Bad',
        backdrop: bg,
        photos: Array.from({ length: 6 }, (_, i) => ({
          x1: 0,
          y1: i * 200,
          x2: 600,
          y2: i * 200 + 100,
        })),
        foregrounds: [],
      }),
    );

    const catalog = new ContentCatalog(join(dir, 'backgrounds'), join(dir, 'stickers'), themesDir);
    expect(catalog.photoTemplates().map((c) => c.id)).toEqual(['party-ok']);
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

  describe('uploadPhotoToImmich (single finalized photo)', () => {
    it('skips when Immich is not enabled', async () => {
      const store = new PhotoStore(dir);
      const { photo } = store.save({
        buffer: Buffer.from('final'),
        mime: 'image/jpeg',
        sessionId: 's',
        seq: 0,
        cameraLabel: 'C',
        cameraId: '',
      });
      const client = new ImmichClient({ enabled: false, baseUrl: '', albumId: '' }, '', store.directory());
      const result = await uploadPhotoToImmich(client, photo, (id, patch) => store.updateMeta(id, patch));
      expect(result.skipped).toBe(true);
      expect(result.uploaded).toBe(false);
      expect(store.get(photo.id)!.immichAssetId).toBeUndefined();
    });

    it('uploads a finalized photo and records the asset id', async () => {
      const store = new PhotoStore(dir);
      const { photo } = store.save({
        buffer: Buffer.from('final'),
        mime: 'image/jpeg',
        sessionId: 's',
        seq: 0,
        cameraLabel: 'C',
        cameraId: '',
      });
      const fetchImpl = mockFetch({
        method: 'POST',
        urlPart: '/api/assets',
        status: 201,
        body: { status: 'created', id: 'imm-final-1' },
      });
      const client = new ImmichClient({ enabled: true, baseUrl: 'http://immich.test', albumId: '' }, 'key', store.directory(), fetchImpl);
      const result = await uploadPhotoToImmich(client, photo, (id, patch) => store.updateMeta(id, patch));
      expect(result.uploaded).toBe(true);
      expect(result.skipped).toBe(false);
      expect(result.assetId).toBe('imm-final-1');
      expect(store.get(photo.id)!.immichAssetId).toBe('imm-final-1');
    });
  });
});

describe('resolveImmichConfig (per-event album ID)', () => {
  it('uses the event album id and ignores IMMICH_ALBUM_ID from env', () => {
    const resolved = resolveImmichConfig(
      { enabled: true, baseUrl: 'http://event.test', albumId: 'album-event' },
      {
        IMMICH_ALBUM_ID: 'album-env',
        IMMICH_BASE_URL: 'http://env.test',
        IMMICH_ENABLED: 'false',
      },
    );
    expect(resolved.albumId).toBe('album-event');
    expect(resolved.baseUrl).toBe('http://env.test');
    expect(resolved.enabled).toBe(false);
  });

  it('keeps the event album id empty even when IMMICH_ALBUM_ID is set', () => {
    const resolved = resolveImmichConfig(
      { enabled: true, baseUrl: 'http://event.test', albumId: '' },
      { IMMICH_ALBUM_ID: 'album-env' },
    );
    expect(resolved.albumId).toBe('');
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
      themesDir: join(dir, 'themes'),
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

  function eventCookie(res: { headers: Record<string, string | string[] | undefined> }): string {
    const raw = res.headers['set-cookie'];
    const value = Array.isArray(raw) ? raw[0] : raw;
    const match = value?.match(/pb_event=([^;]+)/);
    if (!match) throw new Error('missing pb_event cookie');
    return `pb_event=${match[1]}`;
  }

  it('health + public config never leak the admin hash', async () => {
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    const cfg = await app.inject({ method: 'GET', url: '/api/config' });
    expect(cfg.statusCode).toBe(200);
    const body = cfg.json();
    expect(body.title).toBe('BoothStack');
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
      payload: { title: 'New Title', theme: { primary: '#ff0000', accent: '#00ff00', text: '#0000ff', menuBackground: 'x' } },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().title).toBe('New Title');
    expect(ok.json().theme.primary).toBe('#ff0000');
    expect(ok.json().theme.text).toBe('#0000ff');
    // persisted to the ACTIVE event's config.json
    expect(basename(services.config.path())).toBe('config.json');
    const reloaded = new ConfigStore(services.events.eventDir(services.events.defaultId()));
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

    const list0 = await app.inject({ method: 'GET', url: '/api/admin/events', headers: H });
    expect(list0.statusCode).toBe(200);
    expect(list0.json() as EventSummary[]).toHaveLength(1);
    const first = (list0.json() as EventSummary[])[0];
    expect(first.active).toBe(true);

    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/events',
      headers: { ...H, 'Content-Type': 'application/json' },
      payload: { name: 'Wedding' },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json() as { event: EventSummary; config: { title: string } };
    expect(createdBody.event.name).toBe('Wedding');
    expect(createdBody.event.active).toBe(true); // active for the creator
    expect(createdBody.config.title).toBe('Wedding');
    const weddingCookie = eventCookie(created);
    // Create does not change the server-wide default event.
    expect(services.events.defaultId()).toBe(first.id);

    // The creator's list marks Wedding active; a fresh user still sees the default.
    const listWithCookie = (await app.inject({
      method: 'GET',
      url: '/api/admin/events',
      headers: { ...H, Cookie: weddingCookie },
    })).json() as EventSummary[];
    expect(listWithCookie.find((e) => e.id === createdBody.event.id)!.active).toBe(true);
    expect(listWithCookie.find((e) => e.id === first.id)!.active).toBe(false);

    const listFresh = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as EventSummary[];
    expect(listFresh.find((e) => e.id === first.id)!.active).toBe(true);
    expect(listFresh.find((e) => e.id === createdBody.event.id)!.active).toBe(false);

    // Activating the first event sets the admin's cookie, not the server default.
    const act = await app.inject({
      method: 'POST',
      url: `/api/admin/events/${first.id}/activate`,
      headers: { ...H, Cookie: weddingCookie },
    });
    expect(act.statusCode).toBe(200);
    expect((act.json() as { config: { title: string } }).config.title).not.toBe('Wedding');
    expect(services.events.defaultId()).toBe(first.id);
    const firstCookie = eventCookie(act);

    // A fresh user's config still comes from the default event; the admin's
    // config comes from the event they switched to.
    const freshConfig = await app.inject({ method: 'GET', url: '/api/config' });
    expect(freshConfig.json().title).toBe(first.name);
    const adminConfig = await app.inject({
      method: 'GET',
      url: '/api/config',
      headers: { Cookie: firstCookie },
    });
    expect(adminConfig.json().title).toBe(first.name);

    // Delete the non-default Wedding event while the admin is on it.
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/admin/events/${createdBody.event.id}`,
      headers: { ...H, Cookie: weddingCookie },
    });
    expect(del.statusCode).toBe(200);
    expect(services.events.defaultId()).toBe(first.id);
    const delBody = del.json() as { activeId: string; config?: { title: string } };
    expect(delBody.activeId).toBe(first.id); // Wedding was the admin's active event
    expect(delBody.config?.title).toBe(first.name);
    const list2 = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as EventSummary[];
    expect(list2).toHaveLength(1);

    // The last event cannot be deleted.
    const delLast = await app.inject({ method: 'DELETE', url: `/api/admin/events/${list2[0].id}`, headers: H });
    expect(delLast.statusCode).toBe(400);
  });

  it('event short URL /e/<code> selects the event for that user without changing the server default', async () => {
    const H = { 'x-admin-code': '0000' };
    const list = (await app.inject({ method: 'GET', url: '/api/admin/events', headers: H })).json() as {
      id: string;
      code: string;
      name: string;
    }[];
    const first = list[0];
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/events',
      headers: { ...H, 'Content-Type': 'application/json' },
      payload: { name: 'Second' },
    });
    const second = (created.json() as { event: { id: string; code: string } }).event;
    // Create does not change the server-wide default.
    expect(services.events.defaultId()).toBe(first.id);

    // Visiting the second event's short URL selects it for this user only.
    const res = await app.inject({ method: 'GET', url: `/e/${second.code}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(eventCookie(res)).toBe(`pb_event=${second.id}`);
    expect(services.events.defaultId()).toBe(first.id);

    // A fresh user (no cookie) still gets the default event's config.
    const fresh = await app.inject({ method: 'GET', url: '/api/config' });
    expect(fresh.json().title).toBe(first.name);
    // The user who visited the short URL gets the second event's config.
    const selected = await app.inject({
      method: 'GET',
      url: '/api/config',
      headers: { Cookie: eventCookie(res) },
    });
    expect(selected.json().title).toBe('Second');

    // Admin switching also only changes the admin's cookie, not the default.
    const adminSwitch = await app.inject({
      method: 'POST',
      url: `/api/admin/events/${second.id}/activate`,
      headers: { ...H, Cookie: eventCookie(res) },
    });
    expect(adminSwitch.statusCode).toBe(200);
    expect(eventCookie(adminSwitch)).toBe(`pb_event=${second.id}`);
    expect(services.events.defaultId()).toBe(first.id);
    const freshAfterSwitch = await app.inject({ method: 'GET', url: '/api/config' });
    expect(freshAfterSwitch.json().title).toBe(first.name);

    // An unknown/removed event cookie falls back to the default.
    const unknown = await app.inject({
      method: 'GET',
      url: '/api/config',
      headers: { Cookie: 'pb_event=does-not-exist' },
    });
    expect(unknown.json().title).toBe(first.name);
  });

  it('public /api/event returns the current user event code', async () => {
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
    const second = (created.json() as { event: { id: string; code: string } }).event;
    const fresh = await app.inject({ method: 'GET', url: '/api/event' });
    expect(fresh.json().id).toBe(first.id);
    expect(fresh.json().code).toBe(first.code);
    const selected = await app.inject({
      method: 'GET',
      url: '/api/event',
      headers: { Cookie: eventCookie(created) },
    });
    expect(selected.json().id).toBe(second.id);
    expect(selected.json().code).toBe(second.code);
  });

  it('per-user event selection isolates photo libraries and static photo files', async () => {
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
    const second = (created.json() as { event: { id: string; code: string } }).event;
    const firstCookie = `pb_event=${first.id}`;
    const secondCookie = `pb_event=${second.id}`;

    const upFirst = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=s&seq=0',
      headers: { 'content-type': 'image/jpeg', Cookie: firstCookie },
      payload: Buffer.from('first-event-photo'),
    });
    expect(upFirst.statusCode).toBe(201);
    const upSecond = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=s&seq=0',
      headers: { 'content-type': 'image/jpeg', Cookie: secondCookie },
      payload: Buffer.from('second-event-photo'),
    });
    expect(upSecond.statusCode).toBe(201);

    // Each event's admin photo list only contains its own upload.
    const firstPhotos = (await app.inject({
      method: 'GET',
      url: '/api/admin/photos',
      headers: { ...H, Cookie: firstCookie },
    })).json() as { id: string }[];
    expect(firstPhotos).toHaveLength(1);
    expect(firstPhotos[0].id).toBe(upFirst.json().photo.id);
    const secondPhotos = (await app.inject({
      method: 'GET',
      url: '/api/admin/photos',
      headers: { ...H, Cookie: secondCookie },
    })).json() as { id: string }[];
    expect(secondPhotos).toHaveLength(1);
    expect(secondPhotos[0].id).toBe(upSecond.json().photo.id);

    // Static /photos/:file resolves from the user's event directory.
    const firstFile = upFirst.json().photo.file.split('/').pop()!;
    const secondFile = upSecond.json().photo.file.split('/').pop()!;
    const firstRes = await app.inject({
      method: 'GET',
      url: `/photos/${firstFile}`,
      headers: { Cookie: firstCookie },
    });
    expect(firstRes.statusCode).toBe(200);
    expect(firstRes.body).toBe('first-event-photo');
    const secondRes = await app.inject({
      method: 'GET',
      url: `/photos/${secondFile}`,
      headers: { Cookie: secondCookie },
    });
    expect(secondRes.statusCode).toBe(200);
    expect(secondRes.body).toBe('second-event-photo');
    // A user on the first event cannot fetch the second event's file.
    const cross = await app.inject({
      method: 'GET',
      url: `/photos/${secondFile}`,
      headers: { Cookie: firstCookie },
    });
    expect(cross.statusCode).toBe(404);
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

  it('serves theme packs and Photo templates publicly', async () => {
    const themesDir = join(dir, 'themes');
    mkdirSync(join(themesDir, 'wedding', 'backdrops'), { recursive: true });
    mkdirSync(join(themesDir, 'wedding', 'photo-templates'), { recursive: true });
    writeFileSync(join(themesDir, 'wedding', 'backdrops', 'bg.svg'), '<svg/>');
    writeFileSync(
      join(themesDir, 'wedding', 'theme.json'),
      JSON.stringify({
        id: 'wedding',
        name: 'Wedding',
        backdrops: [{ id: 'bg', name: 'Backdrop', file: 'backdrops/bg.svg' }],
        photoTemplates: ['photo-templates/classic-3.json'],
      }),
    );
    writeFileSync(
      join(themesDir, 'wedding', 'photo-templates', 'classic-3.json'),
      JSON.stringify({
        id: 'wedding-classic-3',
        name: 'Classic 3',
        backdrop: { id: 'bg', file: 'backdrops/bg.svg', width: 1200, height: 1800 },
        photos: [
          { x1: 0, y1: 0, x2: 600, y2: 900 },
          { x1: 600, y1: 0, x2: 1200, y2: 900 },
          { x1: 0, y1: 900, x2: 1200, y2: 1800 },
        ],
        foregrounds: [],
      }),
    );

    const themes = await app.inject({ method: 'GET', url: '/api/themes' });
    expect(themes.statusCode).toBe(200);
    expect(themes.json()[0].id).toBe('wedding');
    expect(themes.json()[0].photoTemplates[0].id).toBe('wedding-classic-3');
    expect(themes.json()[0].photoTemplates[0].backdrop.url).toBe('/themes/wedding/backdrops/bg.svg');

    const templates = await app.inject({ method: 'GET', url: '/api/photo-templates' });
    expect(templates.statusCode).toBe(200);
    expect(templates.json()).toHaveLength(1);

    // Legacy alias remains for clients written before the Photo template rename.
    const legacy = await app.inject({ method: 'GET', url: '/api/collages' });
    expect(legacy.statusCode).toBe(200);
    expect(legacy.json()).toHaveLength(1);
  });

  it('photo email route 404s for unknown photo', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/photos/does-not-exist/email',
      payload: { email: 'a@b.co' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('POST /api/photos/:id/immich skips when Immich is unavailable', async () => {
    const upload = await app.inject({
      method: 'POST',
      url: '/api/photos?sessionId=s&seq=0',
      headers: { 'content-type': 'image/jpeg' },
      payload: Buffer.from('final-no-immich'),
    });
    expect(upload.statusCode).toBe(201);
    const photoId = upload.json().photo.id as string;
    const res = await app.inject({ method: 'POST', url: `/api/photos/${photoId}/immich` });
    expect(res.statusCode).toBe(200);
    expect(res.json().skipped).toBe(true);
    expect(res.json().uploaded).toBe(false);
    expect(services.photos.get(photoId)?.immichAssetId).toBeUndefined();
  });

  it('POST /api/photos/:id/immich 404s for unknown photo', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/photos/does-not-exist/immich' });
    expect(res.statusCode).toBe(404);
  });

  it('POST /api/photos/:id/immich uploads when Immich is configured and uses the event album id', async () => {
    const albumCalls: string[] = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('/api/assets') && init?.method === 'POST') {
        return new Response(JSON.stringify({ status: 'created', id: 'imm-http-1' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/albums/') && init?.method === 'PUT') {
        albumCalls.push(u);
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const immichDir = mkdtempSync(join(tmpdir(), 'photobooth-immich-'));
    let immichApp: Awaited<ReturnType<typeof buildApp>>['app'] | null = null;
    try {
      const built = await buildApp({
        dataDir: immichDir,
        backgroundsDir: join(immichDir, 'backgrounds'),
        stickersDir: join(immichDir, 'stickers'),
        webDistDir: join(immichDir, 'no-dist'),
        adminCodeSeed: '0000',
        immichApiKey: 'key',
        env: {
          IMMICH_ENABLED: 'true',
          IMMICH_BASE_URL: 'http://immich.test',
          IMMICH_ALBUM_ID: 'album-env',
        },
      });
      immichApp = built.app;
      await immichApp.ready();
      const cfgRes = await immichApp.inject({
        method: 'PUT',
        url: '/api/admin/config',
        headers: { 'x-admin-code': '0000', 'Content-Type': 'application/json' },
        payload: { immich: { albumId: 'album-event' } },
      });
      expect(cfgRes.statusCode).toBe(200);
      expect(built.services.runtime.immichConfig(null).albumId).toBe('album-event');

      const upload = await immichApp.inject({
        method: 'POST',
        url: '/api/photos?sessionId=s&seq=0&camera=C&cameraId=',
        headers: { 'content-type': 'image/jpeg' },
        payload: Buffer.from('final-jpeg'),
      });
      expect(upload.statusCode).toBe(201);
      const photoId = upload.json().photo.id as string;
      const res = await immichApp.inject({ method: 'POST', url: `/api/photos/${photoId}/immich` });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.uploaded).toBe(true);
      expect(body.assetId).toBe('imm-http-1');
      expect(body.skipped).toBe(false);
      const stored = built.services.runtime.forEvent(null).photos.get(photoId);
      expect(stored?.immichAssetId).toBe('imm-http-1');
      expect(fetchMock).toHaveBeenCalled();
      expect(albumCalls).toHaveLength(1);
      expect(albumCalls[0]).toContain('/api/albums/album-event/assets');
      expect(albumCalls[0]).not.toContain('album-env');
    } finally {
      if (immichApp) await immichApp.close();
      vi.unstubAllGlobals();
      rmSync(immichDir, { recursive: true, force: true });
    }
  });

  it('admin server hostname round-trips and /api/event includes it', async () => {
    const H = { 'x-admin-code': '0000', 'Content-Type': 'application/json' };
    const initial = await app.inject({ method: 'GET', url: '/api/admin/server', headers: H });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().hostname).toBe('');

    const put = await app.inject({
      method: 'PUT',
      url: '/api/admin/server',
      headers: H,
      payload: { hostname: 'booth.example.com' },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().hostname).toBe('booth.example.com');

    const eventInfo = await app.inject({ method: 'GET', url: '/api/event' });
    expect(eventInfo.statusCode).toBe(200);
    expect(eventInfo.json().serverHostname).toBe('booth.example.com');
  });

  it('camera config updates are booth-global and not per-event', async () => {
    const H = { 'x-admin-code': '0000', 'Content-Type': 'application/json' };
    const update = await app.inject({
      method: 'PUT',
      url: '/api/admin/config',
      headers: H,
      payload: { camera: { deviceId: 'cam-global', mirror: false, defaultCameraEffect: 'sepia' } },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().camera).toEqual({ deviceId: 'cam-global', mirror: false, defaultCameraEffect: 'sepia' });

    // Create a second event and switch to it; the global camera follows.
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/events',
      headers: H,
      payload: { name: 'Second' },
    });
    expect(created.statusCode).toBe(201);
    const secondId = created.json().event.id as string;
    const activated = await app.inject({
      method: 'POST',
      url: `/api/admin/events/${secondId}/activate`,
      headers: H,
    });
    expect(activated.statusCode).toBe(200);
    expect(activated.json().config.camera).toEqual({ deviceId: 'cam-global', mirror: false, defaultCameraEffect: 'sepia' });

    // The event config file itself should not carry the global camera override.
    const secondConfig = new ConfigStore(services.events.eventDir(secondId));
    expect(secondConfig.get().camera.deviceId).not.toBe('cam-global');
  });
});