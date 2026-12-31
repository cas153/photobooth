/**
 * Camera Effects pipeline — pure functions over RGBA buffers (no DOM), so
 * every effect is unit-testable in Node and preview/export share one code
 * path (see ADR 0001: canvas effects via pixel math instead of ctx.filter,
 * which Safari does not support on canvas).
 */

/** RGBA pixel buffer used by the pure Camera Effect pipeline. */
export interface PixelBuf {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Known Camera Effect ids (including 'none'). */
export type CameraEffectId =
  | 'none'
  | 'clarendon'
  | 'gingham'
  | 'moon'
  | 'lark'
  | 'reyes'
  | 'juno'
  | 'slumber'
  | 'crema'
  | 'ludwig'
  | 'aden';

/**
 * Instagram-inspired Camera Effects. `none` is always first so guests can
 * clear the effect; the remaining ten are modelled on Instagram's classic
 * Camera Effect set (Clarendon, Gingham, Moon, Lark, Reyes, Juno, Slumber,
 * Crema, Ludwig, Aden) using per-pixel colour grading rather than ctx.filter.
 */
export const CAMERA_EFFECTS: { id: CameraEffectId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'clarendon', label: 'Clarendon' },
  { id: 'gingham', label: 'Gingham' },
  { id: 'moon', label: 'Moon' },
  { id: 'lark', label: 'Lark' },
  { id: 'reyes', label: 'Reyes' },
  { id: 'juno', label: 'Juno' },
  { id: 'slumber', label: 'Slumber' },
  { id: 'crema', label: 'Crema' },
  { id: 'ludwig', label: 'Ludwig' },
  { id: 'aden', label: 'Aden' },
];

/** Narrow an arbitrary config string to a known Camera Effect id. */
export function isCameraEffectId(value: string): value is CameraEffectId {
  return CAMERA_EFFECTS.some((f) => f.id === value);
}

interface CameraEffectSpec {
  /** Additive brightness in 0..255 units. */
  brightness?: number;
  /** Contrast multiplier around 128. */
  contrast?: number;
  /** Saturation multiplier around luma. */
  saturation?: number;
  /** 0..1 blend toward sepia. */
  sepia?: number;
  /** Warm (+) / cool (-) shift in 0..255 units. */
  temperature?: number;
  /** Green (+) / magenta (-) shift in 0..255 units. */
  tint?: number;
  /** 0..1 blend toward fadeColor (faded blacks). */
  fade?: number;
  fadeColor?: [number, number, number];
  /** Convert to greyscale. */
  monochrome?: boolean;
  /** 0..1 darkening toward the corners. */
  vignette?: number;
}

const CAMERA_EFFECT_SPECS: Record<Exclude<CameraEffectId, 'none'>, CameraEffectSpec> = {
  // High contrast, cool tint, bright highlights.
  clarendon: {
    contrast: 1.25,
    saturation: 1.25,
    brightness: 6,
    temperature: -6,
    fade: 0.06,
    fadeColor: [255, 255, 255],
    vignette: 0.12,
  },
  // Warm, faded, vintage, low contrast.
  gingham: {
    contrast: 0.88,
    saturation: 0.75,
    brightness: 10,
    sepia: 0.3,
    temperature: 10,
    fade: 0.15,
    fadeColor: [255, 230, 200],
  },
  // High-contrast monochrome.
  moon: {
    contrast: 1.4,
    brightness: 5,
    monochrome: true,
  },
  // Bright, warm, saturated.
  lark: {
    contrast: 1.08,
    saturation: 1.3,
    brightness: 14,
    temperature: 6,
  },
  // Desaturated, warm, faded vintage.
  reyes: {
    contrast: 0.9,
    saturation: 0.75,
    brightness: 12,
    sepia: 0.25,
    temperature: 8,
    fade: 0.2,
    fadeColor: [240, 225, 210],
  },
  // Saturated, warm, with a slight vignette.
  juno: {
    contrast: 1.18,
    saturation: 1.35,
    brightness: 4,
    temperature: 8,
    vignette: 0.12,
  },
  // Warm, faded, low contrast, heavy sepia.
  slumber: {
    contrast: 0.85,
    saturation: 0.8,
    brightness: 10,
    sepia: 0.4,
    temperature: 12,
    fade: 0.2,
    fadeColor: [245, 225, 200],
  },
  // Soft, warm, desaturated.
  crema: {
    contrast: 0.92,
    saturation: 0.8,
    brightness: 12,
    sepia: 0.2,
    temperature: 6,
    fade: 0.15,
    fadeColor: [250, 235, 220],
  },
  // Muted, warm, slightly desaturated, with contrast.
  ludwig: {
    contrast: 1.1,
    saturation: 0.85,
    brightness: 5,
    temperature: 4,
    fade: 0.1,
    fadeColor: [245, 235, 225],
  },
  // Cool, faded, low saturation.
  aden: {
    contrast: 0.95,
    saturation: 0.7,
    brightness: 10,
    temperature: -4,
    fade: 0.15,
    fadeColor: [225, 235, 245],
  },
};

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Apply one of the Instagram-style Camera Effects in place. */
function applySpec(buf: PixelBuf, spec: CameraEffectSpec): void {
  const d = buf.data;
  const w = buf.width;
  const h = buf.height;
  const contrast = spec.contrast ?? 1;
  const saturation = spec.saturation ?? 1;
  const brightness = spec.brightness ?? 0;
  const sepia = spec.sepia ?? 0;
  const temperature = spec.temperature ?? 0;
  const tint = spec.tint ?? 0;
  const fade = spec.fade ?? 0;
  const fadeColor = spec.fadeColor ?? [255, 255, 255];
  const monochrome = spec.monochrome ?? false;
  const vignette = spec.vignette ?? 0;

  for (let y = 0; y < h; y++) {
    const ny = h > 1 ? y / (h - 1) - 0.5 : 0;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let r = d[o]!;
      let g = d[o + 1]!;
      let b = d[o + 2]!;

      // brightness → contrast → saturation
      r += brightness;
      g += brightness;
      b += brightness;
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
      const l = luma(r, g, b);
      r = l + (r - l) * saturation;
      g = l + (g - l) * saturation;
      b = l + (b - l) * saturation;

      if (sepia > 0) {
        const sr = 0.393 * r + 0.769 * g + 0.189 * b;
        const sg = 0.349 * r + 0.686 * g + 0.168 * b;
        const sb = 0.272 * r + 0.534 * g + 0.131 * b;
        r = r + (sr - r) * sepia;
        g = g + (sg - g) * sepia;
        b = b + (sb - b) * sepia;
      }
      if (temperature !== 0) {
        r += temperature;
        b -= temperature;
      }
      if (tint !== 0) {
        g += tint;
      }
      if (fade > 0) {
        r = r + (fadeColor[0] - r) * fade;
        g = g + (fadeColor[1] - g) * fade;
        b = b + (fadeColor[2] - b) * fade;
      }
      if (monochrome) {
        const l2 = luma(r, g, b);
        r = l2;
        g = l2;
        b = l2;
      }
      if (vignette > 0) {
        const nx = w > 1 ? x / (w - 1) - 0.5 : 0;
        const dist = Math.min(1, Math.sqrt(nx * nx + ny * ny) * 2);
        const v = 1 - vignette * dist * dist;
        r *= v;
        g *= v;
        b *= v;
      }

      d[o] = clamp255(r);
      d[o + 1] = clamp255(g);
      d[o + 2] = clamp255(b);
    }
  }
}

/** Apply a Camera Effect in place. */
export function applyCameraEffect(buf: PixelBuf, cameraEffect: CameraEffectId): void {
  if (cameraEffect === 'none') return;
  const spec = CAMERA_EFFECT_SPECS[cameraEffect];
  if (spec) applySpec(buf, spec);
}

/**
 * Apply Camera Effects only to the camera-snapshot pixels. When `mask` is
 * supplied (foreground alpha, 0..255), pixels outside the mask become
 * transparent, so a replaced Backdrop is not tinted. Without a mask the whole
 * raw frame is tinted.
 */
export function applyCameraEffectToForeground(
  base: PixelBuf,
  mask: Uint8ClampedArray | null,
  cameraEffect: CameraEffectId,
): PixelBuf {
  const fg: PixelBuf = { ...base, data: new Uint8ClampedArray(base.data) };
  if (mask) {
    for (let i = 3; i < mask.length; i += 4) fg.data[i] = mask[i]!;
  }
  applyCameraEffect(fg, cameraEffect);
  return fg;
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
 * Both are admin-tuned in the Stage editor and applied to every AI-cutout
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