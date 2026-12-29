/**
 * Chroma-key background removal — pure pixel math, no DOM dependencies,
 * unit-testable in Node (see ADR 0003).
 *
 * Distance metric: weighted RGB (2·Δr² + 4·Δg² + 3·Δb²) — the 4× weight on
 * green matches human sensitivity and how strongly green spill dominates
 * chroma shots. Distances are normalized by the greatest possible distance
 * from the key color to a corner of the RGB cube, so 1.0 means "as far from
 * the key as any color can be" regardless of which key is used.
 */

export interface ChromaOptions {
  /** Key color as [r,g,b], each 0–255. */
  keyColor: [number, number, number];
  /** 0..1 — chroma distance below this is fully keyed out (alpha 0). */
  tolerance: number;
  /** 0..1 — ramp width beyond tolerance for soft edges. Default 0.15. */
  softness?: number;
  /** 0..1 — spill suppression strength on partially-keyed pixels. Default 0.6. */
  spill?: number;
}

/**
 * Greatest weighted-RGB distance from `key` to any corner of the [0,255]³
 * cube — the normalizer that keeps chromaDistance in [0,1] for any key.
 */
export function maxKeyDistance(key: [number, number, number]): number {
  const [kr, kg, kb] = key;
  const d2 =
    2 * Math.max(kr, 255 - kr) ** 2 +
    4 * Math.max(kg, 255 - kg) ** 2 +
    3 * Math.max(kb, 255 - kb) ** 2;
  return Math.sqrt(d2) / 255;
}

/** Normalized chroma distance of a pixel from the key color, 0..1. */
export function chromaDistance(
  r: number,
  g: number,
  b: number,
  key: [number, number, number],
): number {
  const dr = (r - key[0]) / 255;
  const dg = (g - key[1]) / 255;
  const db = (b - key[2]) / 255;
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / maxKeyDistance(key);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Key out `keyColor` from an RGBA buffer **in place**: writes alpha per
 * pixel (0 = removed) and suppresses color spill on partially-keyed pixels.
 * Input is expected to be opaque video/photo frames.
 */
export function chromaKey(data: Uint8ClampedArray, opts: ChromaOptions): Uint8ClampedArray {
  const softness = Math.max(0.01, opts.softness ?? 0.15);
  const spill = Math.min(1, Math.max(0, opts.spill ?? 0.6));
  const t0 = Math.min(0.95, Math.max(0, opts.tolerance));
  const t1 = Math.min(1.0, t0 + softness);
  const [kr, kg, kb] = opts.keyColor;
  const keyIsGreenish = kg >= kr && kg >= kb;
  const invMax = 1 / maxKeyDistance(opts.keyColor);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const dr = (r - kr) / 255;
    const dg = (g - kg) / 255;
    const db = (b - kb) / 255;
    const d = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) * invMax;
    const alpha = smoothstep(t0, t1, d); // 0 = keyed out, 1 = kept

    if (spill > 0 && alpha < 1 && keyIsGreenish) {
      // Pull an over-dominant green channel back toward max(r,b), scaled by
      // how keyed-out the pixel is (kept pixels are left untouched).
      const maxRB = Math.max(r, b);
      if (g > maxRB) {
        data[i + 1] = maxRB + (g - maxRB) * (1 - spill * (1 - alpha));
      }
    }
    data[i + 3] = Math.round(alpha * 255);
  }
  return data;
}

/** Parse "#rrggbb" (or "#rgb") to [r,g,b]; throws on malformed input. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`invalid hex color: ${hex}`);
  let h = m[1]!;
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [
    Number.parseInt(h.slice(0, 2), 16),
    Number.parseInt(h.slice(2, 4), 16),
    Number.parseInt(h.slice(4, 6), 16),
  ];
}

/**
 * Fraction of pixels whose normalized chroma distance from `keyColor` is
 * below `maxDistance` (default 0.15). Used to detect whether a frame was
 * actually shot against a chroma-key backdrop before enabling prop
 * preservation, so a normal room is not mistaken for a green screen.
 */
export function chromaCoverage(
  data: Uint8ClampedArray,
  keyColor: [number, number, number],
  maxDistance = 0.15,
): number {
  const invMax = 1 / maxKeyDistance(keyColor);
  const [kr, kg, kb] = keyColor;
  let count = 0;
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const dr = (data[i]! - kr) / 255;
    const dg = (data[i + 1]! - kg) / 255;
    const db = (data[i + 2]! - kb) / 255;
    const d = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) * invMax;
    if (d < maxDistance) count++;
  }
  return pixels > 0 ? count / pixels : 0;
}