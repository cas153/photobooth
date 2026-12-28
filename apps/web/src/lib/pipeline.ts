/**
 * Photo effects pipeline — pure functions over RGBA buffers (no DOM), so
 * every effect is unit-testable in Node and preview/export share one code
 * path (see ADR 0001: canvas filters via pixel math instead of ctx.filter,
 * which Safari does not support on canvas).
 */

export interface PixelBuf {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type FilterId =
  | 'none'
  | 'vivid'
  | 'mono'
  | 'sepia'
  | 'cool'
  | 'warm'
  | 'retro'
  | 'noir';

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'mono', label: 'B&W' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'cool', label: 'Cool' },
  { id: 'warm', label: 'Warm' },
  { id: 'retro', label: 'Retro' },
  { id: 'noir', label: 'Noir' },
];

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Apply an artistic color filter in place. */
export function applyFilter(buf: PixelBuf, filter: FilterId): void {
  if (filter === 'none') return;
  const d = buf.data;
  const n = buf.width * buf.height;

  if (filter === 'mono' || filter === 'noir') {
    const contrast = filter === 'noir' ? 1.45 : 1.08;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      let v = clamp255(luma(d[o]!, d[o + 1]!, d[o + 2]!));
      v = clamp255((v - 128) * contrast + 128);
      d[o] = d[o + 1] = d[o + 2] = v;
    }
    return;
  }

  if (filter === 'sepia') {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const r = d[o]!, g = d[o + 1]!, b = d[o + 2]!;
      d[o] = clamp255(0.393 * r + 0.769 * g + 0.189 * b);
      d[o + 1] = clamp255(0.349 * r + 0.686 * g + 0.168 * b);
      d[o + 2] = clamp255(0.272 * r + 0.534 * g + 0.131 * b);
    }
    return;
  }

  if (filter === 'vivid') {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const r = d[o]!, g = d[o + 1]!, b = d[o + 2]!;
      const l = luma(r, g, b);
      let rr = clamp255((l + (r - l) * 1.4 - 128) * 1.12 + 128);
      let gg = clamp255((l + (g - l) * 1.4 - 128) * 1.12 + 128);
      let bb = clamp255((l + (b - l) * 1.4 - 128) * 1.12 + 128);
      d[o] = rr; d[o + 1] = gg; d[o + 2] = bb;
    }
    return;
  }

  if (filter === 'cool' || filter === 'warm' || filter === 'retro') {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      let r = d[o]!, g = d[o + 1]!, b = d[o + 2]!;
      if (filter === 'cool') {
        r *= 0.9; b = clamp255(b * 1.18); g = clamp255(g * 1.02);
      } else if (filter === 'warm') {
        r = clamp255(r * 1.15); b *= 0.88; g = clamp255(g * 1.02);
      } else {
        // retro: faded blacks + warm cast + slight desaturation
        const l = luma(r, g, b);
        r = clamp255((l + (r - l) * 0.85) * 0.92 + 30);
        g = clamp255((l + (g - l) * 0.85) * 0.9 + 26);
        b = clamp255((l + (b - l) * 0.85) * 0.82 + 22);
      }
      d[o] = r; d[o + 1] = g; d[o + 2] = b;
    }
  }
}

/**
 * Brightness adjustment in place. `brightness` is -100..100. When a mask is
 * provided (foreground alpha, 0..255 per pixel), only masked pixels move —
 * this is the "foreground lightness" control from the requirements.
 */
export function applyBrightness(
  buf: PixelBuf,
  brightness: number,
  mask?: Uint8ClampedArray | null,
): void {
  if (brightness === 0) return;
  const amount = brightness * 1.7; // ±100 → ±170, a strong but usable range
  const d = buf.data;
  const n = buf.width * buf.height;
  if (!mask || mask.length < n * 4) {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      d[o] = clamp255(d[o]! + amount);
      d[o + 1] = clamp255(d[o + 1]! + amount);
      d[o + 2] = clamp255(d[o + 2]! + amount);
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const w = mask[o + 3]! / 255;
    if (w <= 0) continue;
    const delta = amount * w;
    d[o] = clamp255(d[o]! + delta);
    d[o + 1] = clamp255(d[o + 1]! + delta);
    d[o + 2] = clamp255(d[o + 2]! + delta);
  }
}

/**
 * Source-over composite of `fg` (RGBA, alpha meaningful) onto `bg`
 * (RGBA or RGB). Both must have identical dimensions. Returns a new buffer.
 */
export function compositeOver(bg: PixelBuf, fg: PixelBuf): PixelBuf {
  if (bg.width !== fg.width || bg.height !== fg.height) {
    throw new Error('compositeOver: dimension mismatch');
  }
  const out = new Uint8ClampedArray(bg.data.length);
  const n = bg.width * bg.height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const fa = (fg.data[o + 3] ?? 255) / 255;
    out[o] = fg.data[o]! * fa + bg.data[o]! * (1 - fa);
    out[o + 1] = fg.data[o + 1]! * fa + bg.data[o + 1]! * (1 - fa);
    out[o + 2] = fg.data[o + 2]! * fa + bg.data[o + 2]! * (1 - fa);
    out[o + 3] = 255;
  }
  return { data: out, width: bg.width, height: bg.height };
}

/** Cover-fit crop rectangle of `src` inside `dstW×dstH` (center crop). */
export function coverFitRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
}

/**
 * Shape an AI segmentation mask in place (alpha channel, 0..255 per pixel).
 * Both curves are endpoint-preserving: fully transparent stays transparent,
 * fully opaque stays opaque, at any settings.
 *
 * - `strength` (0..100) is a gamma around the 0/1 endpoints: low values push
 *   uncertain, low-confidence pixels toward "cut" (tight cutout, no halo);
 *   high values lift them toward "keep" (solid cutout, keeps soft hair/motion).
 *   50 = neutral (raw mask).
 * - `sharpness` (0..100) is contrast around the 50% midpoint: 0 leaves the
 *   mask's own (soft) transition untouched; high values make the edge crisp.
 *
 * Both are admin-tuned in the look editor and applied to every AI-cutout
 * photo (and previewed live there).
 */
export function shapeAiMask(data: Uint8ClampedArray, sharpness = 50, strength = 70): void {
  const s = Math.min(100, Math.max(0, strength)) / 100;
  const h = Math.min(100, Math.max(0, sharpness)) / 100;
  const p = Math.pow(3, 1 - 2 * s); // strength 0 → 3 (tight), 50 → 1, 100 → ⅓ (solid)
  const k = 1 + h * 3.5; // sharpness 0 → 1 (raw), 50 → 2.75, 100 → 4.5 (crisp)
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i] / 255;
    const g = Math.pow(a, p); // strength: gamma (endpoints preserved)
    const v = 0.5 + (g - 0.5) * k; // sharpness: contrast (endpoints preserved, k ≥ 1)
    data[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
}