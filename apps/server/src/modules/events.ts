import { randomBytes } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import {
  DEFAULT_ADMIN_CODE,
  defaultConfig,
  type AppConfig,
  type CameraConfig,
  type EventMeta,
} from '@boothstack/shared';
import { writeJsonAtomic } from '../lib/json-file.js';
import { hashAdminCode } from './auth.js';
import { mergeConfig, normalizeCameraConfig } from './config.js';

/** Booth-global state shared across events (data/state.json). */
interface BoothState {
  /** Default event for users without a `pb_event` cookie (server-wide fallback). */
  activeEventId: string;
  adminCodeHash: string;
  /** Public hostname used for event links/QR codes (empty = page origin). */
  serverHostname: string;
  /** Booth-global camera settings (same for every event). */
  camera: CameraConfig;
}

/** Per-event metadata stored in <event>/meta.json. */
interface EventMetaFile {
  /** Unique tinyurl-style short code (6 chars, a-z0-9) for the /e/<code> URL. */
  code: string;
  createdAt: string;
}

const STATE_FILE = 'state.json';
const EVENTS_DIR = 'events';
const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 6;

function newEventId(): string {
  return `evt_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
}

/** Input/output contract for the event registry module. */
export interface EventRegistry {
  /** Default event for users who have not selected one (server-wide fallback). */
  defaultId(): string;
  eventDir(id: string): string;
  count(): number;
  has(id: string): boolean;
  get(id: string): EventMeta | null;
  adminCodeHash(): string;
  setAdminCode(code: string): void;
  serverHostname(): string;
  setServerHostname(hostname: string): void;
  camera(): CameraConfig;
  setCamera(patch: Partial<CameraConfig>): CameraConfig;
  list(activeId?: string): EventMeta[];
  create(name: string, baseEventId?: string): EventMeta;
  remove(id: string): boolean;
  idForCode(code: string): string | null;
}

/**
 * Manages the booth's multiple "events". Each event is a directory under
 * `data/events/<id>/` holding its own `config.json`, `photos/` and
 * `email-queue.json`. Booth-global state — the default event fallback and the
 * admin code hash — lives in `data/state.json`, so the admin code is shared
 * across events while every event keeps its own appearance, behaviour and
 * photo library. The active event is per-user state (cookie), not server-wide.
 *
 * On first boot with pre-events data (`data/config.json` + `data/photos/`), the
 * legacy files are migrated into a first event automatically (copy → verify →
 * remove, so a failure never loses data).
 */
export class EventStore implements EventRegistry {
  private readonly dataDir: string;
  private readonly eventsDir: string;
  private readonly stateFile: string;
  private state: BoothState;

  constructor(dataDir: string, adminCodeSeed?: string) {
    this.dataDir = resolve(dataDir);
    this.eventsDir = resolve(dataDir, EVENTS_DIR);
    this.stateFile = resolve(dataDir, STATE_FILE);
    mkdirSync(this.eventsDir, { recursive: true });
    const migrated = this.migrateLegacyIfNeeded();
    this.state = this.loadOrCreateState(migrated, adminCodeSeed);
    this.ensureMeta(); // every event gets a unique /e/<code> short code
  }

  // ---- Legacy migration ---------------------------------------------------

  private listEventDirs(): string[] {
    if (!existsSync(this.eventsDir)) return [];
    return readdirSync(this.eventsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  }

  /**
   * Move a pre-events `data/` (config.json + photos/ + email-queue.json) into a
   * first event directory. Each copy is tracked; the originals are only removed
   * after every copy succeeded, so a failure never loses data. An empty photos
   * directory is valid (a booth that hasn't captured yet) — success is whether
   * the copy threw, not whether it produced files.
   */
  private migrateLegacyIfNeeded(): { id: string; adminCodeHash?: string; camera?: CameraConfig } | null {
    if (this.listEventDirs().length > 0) return null; // events already exist
    const legacyConfig = resolve(this.dataDir, 'config.json');
    const legacyPhotos = resolve(this.dataDir, 'photos');
    const legacyQueue = resolve(this.dataDir, 'email-queue.json');
    if (!existsSync(legacyConfig) && !existsSync(legacyPhotos)) return null;

    const id = newEventId();
    const dir = resolve(this.eventsDir, id);
    mkdirSync(join(dir, 'photos'), { recursive: true });

    let adminCodeHash: string | undefined;
    let camera: CameraConfig | undefined;
    let ok = true;
    if (existsSync(legacyConfig)) {
      try {
        const cfg = JSON.parse(readFileSync(legacyConfig, 'utf8')) as Partial<AppConfig>;
        adminCodeHash = cfg.adminCodeHash;
        camera = cfg.camera;
        delete cfg.adminCodeHash; // admin code is booth-global now (state.json)
        writeJsonAtomic(join(dir, 'config.json'), cfg);
      } catch (err) {
        ok = false;
        console.error('[events] could not copy legacy config.json during migration:', err);
      }
    }
    if (existsSync(legacyPhotos)) {
      try {
        cpSync(legacyPhotos, join(dir, 'photos'), { recursive: true });
      } catch (err) {
        ok = false;
        console.error('[events] could not copy legacy photos during migration:', err);
      }
    }
    if (existsSync(legacyQueue)) {
      try {
        writeFileSync(join(dir, 'email-queue.json'), readFileSync(legacyQueue));
      } catch (err) {
        ok = false;
        console.error('[events] could not copy legacy email-queue.json:', err);
      }
    }

    if (!ok) {
      console.error('[events] migration copy failed — leaving legacy data untouched');
      rmSync(dir, { recursive: true, force: true });
      return null;
    }

    // Every copy succeeded — safe to remove the originals.
    try {
      if (existsSync(legacyConfig)) rmSync(legacyConfig);
      if (existsSync(legacyPhotos)) rmSync(legacyPhotos, { recursive: true, force: true });
      if (existsSync(legacyQueue)) rmSync(legacyQueue);
    } catch (err) {
      console.error('[events] migration copied data but failed to remove legacy files:', err);
    }
    console.log(`[events] migrated legacy data into event ${id}`);
    return { id, adminCodeHash, camera };
  }

  // ---- State ---------------------------------------------------------------

  private readEventCamera(id: string): CameraConfig | null {
    try {
      const cfgFile = join(this.eventDir(id), 'config.json');
      if (!existsSync(cfgFile)) return null;
      const cfg = JSON.parse(readFileSync(cfgFile, 'utf8')) as Partial<AppConfig>;
      return cfg.camera ? normalizeCameraConfig(cfg.camera) : null;
    } catch {
      return null;
    }
  }

  private loadOrCreateState(
    migrated: { id: string; adminCodeHash?: string; camera?: CameraConfig } | null,
    adminCodeSeed?: string,
  ): BoothState {
    const dirs = this.listEventDirs();
    const seedHash = hashAdminCode(adminCodeSeed ?? DEFAULT_ADMIN_CODE);
    let state: BoothState | null = null;
    if (existsSync(this.stateFile)) {
      try {
        const s = JSON.parse(readFileSync(this.stateFile, 'utf8')) as Partial<BoothState>;
        const activeId = dirs.includes(s.activeEventId ?? '') ? (s.activeEventId as string) : dirs[0];
        if (activeId) {
          state = {
            activeEventId: activeId,
            adminCodeHash: s.adminCodeHash ?? seedHash,
            serverHostname: s.serverHostname ?? '',
            camera: normalizeCameraConfig(s.camera ?? this.readEventCamera(activeId) ?? defaultConfig().camera),
          };
        }
      } catch (err) {
        console.error('[events] corrupt state.json, recreating:', err);
      }
    }
    // No valid state: use the migrated event, the first existing one, or make one.
    if (!state) {
      let activeId = migrated?.id ?? dirs[0];
      const adminCodeHash = migrated?.adminCodeHash ?? seedHash;
      if (!activeId || !dirs.includes(activeId)) {
        activeId = this.createEventDir(defaultConfig());
      }
      state = {
        activeEventId: activeId,
        adminCodeHash,
        serverHostname: '',
        camera: normalizeCameraConfig(migrated?.camera ?? this.readEventCamera(activeId) ?? defaultConfig().camera),
      };
    }
    writeJsonAtomic(this.stateFile, state);
    return state;
  }

  private persistState(): void {
    writeJsonAtomic(this.stateFile, this.state);
  }

  /** Create an event directory with the given config (does not activate it). */
  private createEventDir(cfg: AppConfig, nameOverride?: string): string {
    const id = newEventId();
    const dir = resolve(this.eventsDir, id);
    mkdirSync(join(dir, 'photos'), { recursive: true });
    const clean: AppConfig = { ...cfg };
    if (nameOverride) clean.title = nameOverride;
    delete clean.adminCodeHash; // admin code is booth-global
    writeJsonAtomic(join(dir, 'config.json'), clean);
    return id;
  }

  // ---- Event short codes (/e/<code>) ---------------------------------------

  private metaFile(id: string): string {
    return join(this.eventDir(id), 'meta.json');
  }

  private readMeta(id: string): EventMetaFile | null {
    try {
      return JSON.parse(readFileSync(this.metaFile(id), 'utf8')) as EventMetaFile;
    } catch {
      return null;
    }
  }

  private writeMeta(id: string, meta: EventMetaFile): void {
    writeJsonAtomic(this.metaFile(id), meta);
  }

  private dirMtime(id: string): string {
    try {
      return statSync(this.eventDir(id)).mtime.toISOString();
    } catch {
      return new Date().toISOString();
    }
  }

  private existingCodes(): Set<string> {
    const codes = new Set<string>();
    for (const id of this.listEventDirs()) {
      const code = this.readMeta(id)?.code;
      if (code) codes.add(code);
    }
    return codes;
  }

  /** Random 6-char [a-z0-9] code, retried until it doesn't collide. */
  private generateCode(taken: Set<string>): string {
    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = randomBytes(CODE_LENGTH);
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET.charAt(bytes[i]! % CODE_ALPHABET.length);
      }
      if (!taken.has(code)) return code;
    }
    // Astronomically unlikely fallback: base36 timestamp tail.
    return Date.now().toString(36).slice(-CODE_LENGTH).padStart(CODE_LENGTH, '0');
  }

  /** Ensure every event has a meta.json with a unique short code. */
  private ensureMeta(): void {
    const taken = this.existingCodes();
    for (const id of this.listEventDirs()) {
      const meta = this.readMeta(id);
      const createdAt = meta?.createdAt ?? this.dirMtime(id);
      if (!meta?.code) {
        const code = this.generateCode(taken);
        taken.add(code);
        this.writeMeta(id, { code, createdAt });
      } else if (!meta.createdAt) {
        this.writeMeta(id, { code: meta.code, createdAt });
      }
    }
  }

  /** Resolve a /e/<code> short code to its event id (null if unknown). */
  idForCode(code: string): string | null {
    if (!/^[a-z0-9]{6}$/.test(code)) return null;
    for (const id of this.listEventDirs()) {
      if (this.readMeta(id)?.code === code) return id;
    }
    return null;
  }

  // ---- Public API ----------------------------------------------------------

  defaultId(): string {
    return this.state.activeEventId;
  }

  eventDir(id: string): string {
    return resolve(this.eventsDir, id);
  }

  count(): number {
    return this.listEventDirs().length;
  }

  has(id: string): boolean {
    return this.listEventDirs().includes(id);
  }

  get(id: string): EventMeta | null {
    return this.has(id) ? this.eventMeta(id, id) : null;
  }

  adminCodeHash(): string {
    return this.state.adminCodeHash;
  }

  setAdminCode(code: string): void {
    this.state.adminCodeHash = hashAdminCode(code);
    this.persistState();
  }

  serverHostname(): string {
    return this.state.serverHostname;
  }

  setServerHostname(hostname: string): void {
    this.state.serverHostname = hostname.trim().slice(0, 200);
    this.persistState();
  }

  camera(): CameraConfig {
    return this.state.camera;
  }

  setCamera(patch: Partial<CameraConfig>): CameraConfig {
    const next = { ...this.state.camera };
    if (patch.deviceId !== undefined) next.deviceId = patch.deviceId;
    if (patch.mirror !== undefined) next.mirror = patch.mirror;
    if (patch.defaultCameraEffect !== undefined) next.defaultCameraEffect = patch.defaultCameraEffect;
    this.state.camera = next;
    this.persistState();
    return this.state.camera;
  }

  private eventMeta(id: string, activeId: string = this.state.activeEventId): EventMeta {
    const dir = this.eventDir(id);
    let name = 'Untitled event';
    const meta = this.readMeta(id);
    const createdAt = meta?.createdAt ?? this.dirMtime(id);
    try {
      const cfgFile = join(dir, 'config.json');
      if (existsSync(cfgFile)) {
        const cfg = JSON.parse(readFileSync(cfgFile, 'utf8')) as Partial<AppConfig>;
        if (cfg.title) name = cfg.title;
      }
    } catch {
      /* fall back to placeholder */
    }
    let photoCount = 0;
    try {
      const indexFile = join(dir, 'photos', 'index.json');
      if (existsSync(indexFile)) {
        const idx = JSON.parse(readFileSync(indexFile, 'utf8')) as unknown[];
        if (Array.isArray(idx)) photoCount = idx.length;
      }
    } catch {
      /* corrupt index → 0 */
    }
    return {
      id,
      name,
      createdAt,
      code: meta?.code ?? '',
      photoCount,
      active: id === activeId,
    };
  }

  list(activeId?: string): EventMeta[] {
    return this.listEventDirs().map((id) => this.eventMeta(id, activeId ?? this.state.activeEventId));
  }

  /**
   * Create a new event inheriting the settings of the user's current event (or
   * the default event). The new event is returned as active for the requesting
   * user; the server-wide default event is not changed.
   */
  create(name: string, baseEventId?: string): EventMeta {
    const baseId = baseEventId && this.has(baseEventId) ? baseEventId : this.state.activeEventId;
    let cfg = defaultConfig();
    try {
      const cfgFile = join(this.eventDir(baseId), 'config.json');
      if (existsSync(cfgFile)) {
        cfg = mergeConfig(defaultConfig(), JSON.parse(readFileSync(cfgFile, 'utf8')) as Partial<AppConfig>);
      }
    } catch (err) {
      console.error('[events] could not inherit event config, using defaults:', err);
    }
    // Each event gets its own Immich album: never inherit the base event's
    // album id. Other Immich settings (enabled/base URL) still inherit so a
    // new event only needs its album id set.
    cfg = { ...cfg, immich: { ...cfg.immich, albumId: '' } };
    const id = this.createEventDir(cfg, name);
    this.writeMeta(id, {
      code: this.generateCode(this.existingCodes()),
      createdAt: new Date().toISOString(),
    });
    return this.eventMeta(id, id);
  }

  /** Delete an event + its photos. The last remaining event cannot be deleted. */
  remove(id: string): boolean {
    const dirs = this.listEventDirs();
    if (dirs.length <= 1) return false; // always keep at least one event
    if (!dirs.includes(id)) return false;
    rmSync(this.eventDir(id), { recursive: true, force: true });
    if (this.state.activeEventId === id) {
      this.state.activeEventId = this.listEventDirs()[0]!;
      this.persistState();
    }
    return true;
  }
}
