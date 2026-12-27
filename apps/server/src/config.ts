import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  DEFAULT_ADMIN_CODE,
  defaultConfig,
  type AppConfig,
} from '@photobooth/shared';

export function hashAdminCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function verifyAdminCode(code: string, hash: string): boolean {
  const a = Buffer.from(hashAdminCode(code), 'utf8');
  const b = Buffer.from(hash, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Atomic write: temp file + rename, so a crash never leaves half a config. */
function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  renameSync(tmp, file);
}

export class ConfigStore {
  private readonly file: string;
  private config: AppConfig;

  constructor(dataDir: string, seedAdminCode?: string) {
    this.file = resolve(dataDir, 'config.json');
    this.config = this.load(seedAdminCode);
  }

  private load(seedAdminCode?: string): AppConfig {
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<AppConfig>;
        return mergeConfig(defaultConfig(parsed.adminCodeHash ?? hashAdminCode(seedAdminCode ?? DEFAULT_ADMIN_CODE)), parsed);
      } catch (err) {
        console.error('[config] failed to read config.json, using defaults:', err);
      }
    }
    const code = seedAdminCode && seedAdminCode.length > 0 ? seedAdminCode : DEFAULT_ADMIN_CODE;
    const cfg = defaultConfig(hashAdminCode(code));
    writeJsonAtomic(this.file, cfg);
    return cfg;
  }

  get(): AppConfig {
    return this.config;
  }

  /** Shallow-merge a validated patch; persists immediately. */
  update(patch: Partial<AppConfig>): AppConfig {
    this.config = mergeConfig(this.config, patch);
    writeJsonAtomic(this.file, this.config);
    return this.config;
  }

  setAdminCode(newCode: string): void {
    this.config = { ...this.config, adminCodeHash: hashAdminCode(newCode) };
    writeJsonAtomic(this.file, this.config);
  }

  path(): string {
    return this.file;
  }
}

/**
 * Deep-merge for plain objects, replace for arrays/primitives.
 * Unknown keys are ignored (forward/backward compatible configs).
 */
export function mergeConfig(base: AppConfig, patch: Partial<AppConfig>): AppConfig {
  const merge = <T extends object>(a: T, b: Partial<T>): T => {
    const out = { ...a } as Record<string, unknown>;
    for (const [k, v] of Object.entries(b ?? {})) {
      if (v === undefined) continue;
      const av = (a as Record<string, unknown>)[k];
      out[k] =
        av && typeof av === 'object' && !Array.isArray(av) && typeof v === 'object' && !Array.isArray(v)
          ? (merge(av as object, v as object) as unknown)
          : v;
    }
    return out as T;
  };
  return merge(base, patch);
}