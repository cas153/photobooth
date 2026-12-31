import { resolve } from 'node:path';
import { defaultConfig, type AppConfig, type CameraConfig } from '@boothstack/shared';
import { readJsonFile, writeJsonAtomic } from '../lib/json-file.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Rename legacy config keys written before the glossary terminology refactor.
 * Existing event config files stay loadable; the next save writes the new keys.
 */
export function migrateLegacyConfig(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(isPlainObject(raw) ? raw : {}) };

  if (isPlainObject(out.behavior)) {
    const behavior = { ...out.behavior };
    if (behavior.filtersEnabled !== undefined && behavior.cameraEffectsEnabled === undefined) {
      behavior.cameraEffectsEnabled = behavior.filtersEnabled;
    }
    delete behavior.filtersEnabled;
    if (behavior.backgroundChangeAllowed !== undefined && behavior.backdropChangeAllowed === undefined) {
      behavior.backdropChangeAllowed = behavior.backgroundChangeAllowed;
    }
    delete behavior.backgroundChangeAllowed;
    if (behavior.defaultBackgroundMode !== undefined && behavior.defaultCutoutMode === undefined) {
      behavior.defaultCutoutMode = behavior.defaultBackgroundMode;
    }
    delete behavior.defaultBackgroundMode;
    if (behavior.defaultBackgroundId !== undefined && behavior.defaultBackdropId === undefined) {
      behavior.defaultBackdropId = behavior.defaultBackgroundId;
    }
    delete behavior.defaultBackgroundId;
    out.behavior = behavior;
  }

  if (isPlainObject(out.camera)) {
    const camera = { ...out.camera };
    if (camera.colorFilter !== undefined && camera.defaultCameraEffect === undefined) {
      camera.defaultCameraEffect = camera.colorFilter;
    }
    delete camera.colorFilter;
    out.camera = camera;
  }

  if (out.collage !== undefined && out.photoTemplates === undefined) {
    out.photoTemplates = out.collage;
    delete out.collage;
  }
  return out;
}

/** Normalize a persisted/legacy camera config (state.json or config.json). */
export function normalizeCameraConfig(raw: unknown, fallback: CameraConfig = defaultConfig().camera): CameraConfig {
  const rec = isPlainObject(raw) ? raw : {};
  const effect =
    typeof rec.defaultCameraEffect === 'string'
      ? rec.defaultCameraEffect
      : typeof rec.colorFilter === 'string'
        ? rec.colorFilter
        : fallback.defaultCameraEffect;
  return {
    deviceId: typeof rec.deviceId === 'string' ? rec.deviceId : fallback.deviceId,
    mirror: typeof rec.mirror === 'boolean' ? rec.mirror : fallback.mirror,
    defaultCameraEffect: effect,
  };
}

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
export function mergeConfig(base: AppConfig, patch: Partial<AppConfig> | Record<string, unknown>): AppConfig {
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
  return merge(base, migrateLegacyConfig(patch) as Partial<AppConfig>);
}
