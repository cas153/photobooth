/**
 * Editor caches: background images by URL and segmentation masks by
 * (raw canvas, mode, key params). Keeps the slow AI mask generation out of
 * filter/brightness re-renders (ADR 0003).
 */

import type { BackgroundMode } from '@boothstack/shared';
import { computeMask, loadImageCached } from './process';

export interface MaskParams {
  mode: BackgroundMode;
  keyColor: string;
  tolerance: number;
  softness: number;
  aiSharpness: number;
  aiStrength: number;
}

const maskCache = new WeakMap<HTMLCanvasElement, Map<string, Uint8ClampedArray | null>>();

/** Load a background image with caching; null on failure. */
export async function getCachedBackground(url: string): Promise<HTMLImageElement | null> {
  try {
    return await loadImageCached(url);
  } catch {
    return null;
  }
}

/** Compute (or reuse) the alpha-only mask for `raw` under the given params. */
export async function getCachedMask(raw: HTMLCanvasElement, params: MaskParams): Promise<Uint8ClampedArray | null> {
  if (params.mode === 'none') return null;
  let perCanvas = maskCache.get(raw);
  if (!perCanvas) {
    perCanvas = new Map();
    maskCache.set(raw, perCanvas);
  }
  const key = `${params.mode}|${params.keyColor}|${params.tolerance}|${params.softness}|${params.aiSharpness}|${params.aiStrength}`;
  if (perCanvas.has(key)) return perCanvas.get(key) ?? null;

  const mask = await computeMask(raw, {
    mode: params.mode,
    background: null,
    keyColor: params.keyColor,
    tolerance: params.tolerance,
    softness: params.softness,
    aiSharpness: params.aiSharpness,
    aiStrength: params.aiStrength,
    filter: 'none',
    brightness: 0,
  });
  perCanvas.set(key, mask);
  return mask;
}
