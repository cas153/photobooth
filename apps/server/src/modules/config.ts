import { resolve } from 'node:path';
import { defaultConfig, type AppConfig } from '@photobooth/shared';
import { readJsonFile, writeJsonAtomic } from '../lib/json-file.js';

/**
 * Per-event config store (data/events/<id>/config.json).
 * `get()` returns the current config; `update()` deep-merges a patch and
 * persists immediately, returning the merged result.
 */
export class ConfigStore {
  private readonly file: string;
  private config: AppConfig;

  constructor(dataDir: string) {
    this.file = resolve(dataDir, 'config.json');
    this.config = this.load();
  }

  private load(): AppConfig {
    const parsed = readJsonFile<Partial<AppConfig> | null>(this.file, null, (err) =>
      console.error('[config] failed to read config.json, using defaults:', err),
    );
    if (parsed) {
      // adminCodeHash is booth-global (data/state.json) — never seeded here.
      return mergeConfig(defaultConfig(), parsed);
    }
    const cfg = defaultConfig();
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
