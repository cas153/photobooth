/**
 * Canvas-level photo processing: composes background replacement (chroma or
 * AI segmentation), artistic filters, and foreground brightness into a final
 * canvas. The pure pixel math lives in pipeline.ts/chroma.ts (Node-testable);
 * this module wires it to DOM canvases.
 *
 * Split into two stages so the editor can cache the (slow) segmentation mask
 * and re-apply cheap filter/brightness changes without re-running ML:
 *   1. computeMask(raw, opts)   → alpha-only mask or null
 *   2. composePhoto(raw, mask, opts) → final canvas
 */

import { chromaCoverage, chromaKey, hexToRgb } from './chroma';
import {
  applyBrightness,
  applyFilter,
  compositeOver,
  coverFitRect,
  shapeAiMask,
  type FilterId,
  type PixelBuf,
} from './pipeline';
import { segmentPerson } from './segmenter';

export interface ProcessOptions {
  /** Background replacement mode. */
  mode: 'none' | 'chroma' | 'ai';
  /** Background image (composited behind the masked foreground when set). */
  background: HTMLImageElement | null;
  /** Chroma key color #rrggbb. */
  keyColor: string;
  /** 0..1 chroma tolerance. */
  tolerance: number;
  /** 0..1 chroma edge softness (feathered cutouts). Default 0.15. */
  softness?: number;
  /** 0..100 AI mask edge sharpness (default 50). See shapeAiMask. */
  aiSharpness?: number;
  /** 0..100 AI mask strength (default 70). See shapeAiMask. */
  aiStrength?: number;
  /** Artistic color filter. */
  filter: FilterId;
  /** -100..100; applied to foreground (masked) pixels when a mask exists. */
  brightness: number;
}

function toBuf(canvas: HTMLCanvasElement): PixelBuf {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: imageData.data, width: canvas.width, height: canvas.height };
}

function bufToCanvas(buf: PixelBuf): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), buf.width, buf.height), 0, 0);
  return canvas;
}

/** Draw an image cover-fit (center crop) into a canvas context of w×h. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
): void {
  const { sx, sy, sw, sh } = coverFitRect(img.naturalWidth, img.naturalHeight, w, h);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/** Load an image from a URL (used for backgrounds). */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load image: ${url}`));
    img.src = url;
  });
}

/** loadImage with a module-level cache (backgrounds re-used across screens). */
const imageCache = new Map<string, Promise<HTMLImageElement>>();
export function loadImageCached(url: string): Promise<HTMLImageElement> {
  let p = imageCache.get(url);
  if (!p) {
    p = loadImage(url).catch((err) => {
      imageCache.delete(url); // allow retry after a transient failure
      throw err;
    });
    imageCache.set(url, p);
  }
  return p;
}

/** Scale a mask buffer to target dimensions via canvas resampling. */
function scaleMask(
  mask: { data: Uint8ClampedArray; width: number; height: number },
  targetW: number,
  targetH: number,
): Uint8ClampedArray {
  if (mask.width === targetW && mask.height === targetH) return mask.data;
  const src = bufToCanvas({ ...mask });
  const dst = document.createElement('canvas');
  dst.width = targetW;
  dst.height = targetH;
  const ctx = dst.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, 0, 0, targetW, targetH);
  return ctx.getImageData(0, 0, targetW, targetH).data;
}

/**
 * Stage 1 — compute an **alpha-only** mask (RGB zeroed, alpha = keep-weight)
 * for the given mode, or null when no masking applies / ML unavailable.
 *  - chroma: key out the backdrop color
 *  - ai: MediaPipe person-segmentation confidence
 */
export async function computeMask(
  raw: HTMLCanvasElement,
  opts: ProcessOptions,
): Promise<Uint8ClampedArray | null> {
  const n = raw.width * raw.height;
  if (opts.mode === 'none') return null;

  if (opts.mode === 'chroma') {
    const buf = toBuf(raw);
    chromaKey(buf.data, {
      keyColor: hexToRgb(opts.keyColor),
      tolerance: opts.tolerance,
      softness: opts.softness,
    });
    const mask = new Uint8ClampedArray(n * 4);
    for (let i = 3; i < mask.length; i += 4) mask[i] = buf.data[i]!;
    return mask;
  }

  // ai
  const mask = await segmentPerson(raw);
  if (!mask) return null; // segmentation unavailable → caller keeps original
  const scaled = scaleMask(mask, raw.width, raw.height);
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = scaled[i]!;
  // Admin-tuned edge shaping (sharpness/strength) applied to every AI mask.
  shapeAiMask(out, opts.aiSharpness, opts.aiStrength);

  // The selfie model only knows "person". When the frame is shot against a
  // chroma-key backdrop, union the chroma mask in so props the guest holds
  // up (which the model classifies as background) stay in the foreground.
  // Only do this when a substantial share of the frame is actually near the
  // configured key colour; otherwise a normal room would be kept whole.
  const rawBuf = toBuf(raw);
  const key = hexToRgb(opts.keyColor);
  if (chromaCoverage(rawBuf.data, key) > 0.2) {
    chromaKey(rawBuf.data, {
      keyColor: key,
      tolerance: opts.tolerance,
      softness: opts.softness,
    });
    for (let i = 3; i < out.length; i += 4) {
      const ai = out[i]!;
      const c = rawBuf.data[i]!;
      out[i] = ai > c ? ai : c;
    }
  }
  return out;
}

/**
 * Stage 2 — compose final pixels: mask over background (or neutral backdrop),
 * then artistic filter, then brightness (masked → foreground lightness).
 * `raw` is never mutated; `mask` may be null (mode "none").
 */
export function composePhoto(
  raw: HTMLCanvasElement,
  mask: Uint8ClampedArray | null,
  opts: ProcessOptions,
): HTMLCanvasElement {
  const base = toBuf(raw);

  let out: PixelBuf;
  if (mask) {
    const fg = { ...base, data: new Uint8ClampedArray(base.data) };
    for (let i = 3; i < mask.length; i += 4) fg.data[i] = mask[i]!; // alpha only

    let backdrop: PixelBuf;
    if (opts.background) {
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = raw.width;
      bgCanvas.height = raw.height;
      const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true })!;
      drawCover(bgCtx, opts.background, raw.width, raw.height);
      backdrop = toBuf(bgCanvas);
    } else {
      // Neutral dark backdrop (explicitly opaque).
      backdrop = {
        data: new Uint8ClampedArray(raw.width * raw.height * 4),
        width: raw.width,
        height: raw.height,
      };
      for (let i = 3; i < backdrop.data.length; i += 4) backdrop.data[i] = 255;
    }
    out = compositeOver(backdrop, fg);
  } else {
    out = base;
  }

  applyFilter(out, opts.filter);
  applyBrightness(out, opts.brightness, mask);

  return bufToCanvas(out);
}

/** Convenience: mask + compose in one call (used by the camera screen). */
export async function processPhoto(
  raw: HTMLCanvasElement,
  opts: ProcessOptions,
): Promise<HTMLCanvasElement> {
  const mask = await computeMask(raw, opts);
  return composePhoto(raw, mask, opts);
}