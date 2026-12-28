import { describe, it, expect } from 'vitest';
import {
  applyBrightness,
  applyFilter,
  compositeOver,
  coverFitRect,
  shapeAiMask,
  type FilterId,
  type PixelBuf,
} from '../src/lib/pipeline';

function buf(w: number, h: number, fill: [number, number, number, number]): PixelBuf {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3];
  }
  return { data, width: w, height: h };
}

const FILTER_IDS: FilterId[] = ['none', 'vivid', 'mono', 'sepia', 'cool', 'warm', 'retro', 'noir'];

describe('applyFilter', () => {
  it('leaves pixels untouched for "none"', () => {
    const b = buf(2, 2, [100, 150, 200, 255]);
    const copy = new Uint8ClampedArray(b.data);
    applyFilter(b, 'none');
    expect(b.data).toEqual(copy);
  });

  it('mono makes R=G=B', () => {
    const b = buf(1, 1, [200, 100, 50, 255]);
    applyFilter(b, 'mono');
    expect(b.data[0]).toBe(b.data[1]);
    expect(b.data[1]).toBe(b.data[2]);
  });

  it('noir is higher-contrast mono than mono', () => {
    const dark = buf(1, 1, [60, 60, 60, 255]);
    const light = buf(1, 1, [200, 200, 200, 255]);
    applyFilter(dark, 'noir');
    applyFilter(light, 'noir');
    const monoDark = buf(1, 1, [60, 60, 60, 255]);
    applyFilter(monoDark, 'mono');
    expect(dark.data[0]).toBeLessThan(monoDark.data[0]); // noir pushes darks down
  });

  it('sepia warms the color channels', () => {
    const b = buf(1, 1, [100, 100, 250, 255]); // blue-ish input
    applyFilter(b, 'sepia');
    expect(b.data[0]!).toBeGreaterThan(b.data[2]!); // red > blue after sepia
  });

  it('every filter keeps alpha intact and stays in range', () => {
    for (const id of FILTER_IDS) {
      const b = buf(3, 3, [10, 200, 90, 128]);
      applyFilter(b, id);
      for (let i = 0; i < b.data.length; i += 4) {
        expect(b.data[i + 3]).toBe(128); // alpha untouched
        for (let c = 0; c < 3; c++) {
          expect(b.data[i + c]).toBeGreaterThanOrEqual(0);
          expect(b.data[i + c]).toBeLessThanOrEqual(255);
        }
      }
    }
  });

  it('vivid increases saturation vs the source', () => {
    const src: [number, number, number] = [180, 120, 90];
    const plain = buf(1, 1, [...src, 255]);
    const vivid = buf(1, 1, [...src, 255]);
    applyFilter(vivid, 'vivid');
    const spread = (d: Uint8ClampedArray) => Math.max(d[0]!, d[1]!, d[2]!) - Math.min(d[0]!, d[1]!, d[2]!);
    expect(spread(vivid.data)).toBeGreaterThan(spread(plain.data));
  });
});

describe('applyBrightness', () => {
  it('is a no-op at 0', () => {
    const b = buf(1, 1, [100, 100, 100, 255]);
    applyBrightness(b, 0);
    expect(b.data[0]).toBe(100);
  });

  it('brightens all channels when unmasked', () => {
    const b = buf(1, 1, [100, 100, 100, 255]);
    applyBrightness(b, 50);
    expect(b.data[0]).toBeGreaterThan(100);
    expect(b.data[1]).toBe(b.data[0]);
  });

  it('darkens at negative values and clamps at 0', () => {
    const b = buf(1, 1, [30, 30, 30, 255]);
    applyBrightness(b, -100);
    expect(b.data[0]).toBe(0);
  });

  it('respects the mask: masked-out pixels unchanged', () => {
    const b = buf(2, 1, [100, 100, 100, 255]);
    // mask: first pixel fully kept (alpha 255), second fully masked out (alpha 0)
    const mask = new Uint8ClampedArray(8);
    mask[3] = 255; // pixel 0 alpha
    mask[7] = 0; // pixel 1 alpha
    applyBrightness(b, 80, mask);
    expect(b.data[0]).toBeGreaterThan(100); // brightened
    expect(b.data[4]).toBe(100); // untouched
  });

  it('mask weight scales the effect (half alpha → half delta)', () => {
    const b = buf(1, 1, [100, 100, 100, 255]);
    const ref = buf(1, 1, [100, 100, 100, 255]);
    const full = new Uint8ClampedArray([0, 0, 0, 255]);
    const half = new Uint8ClampedArray([0, 0, 0, 128]);
    applyBrightness(b, 60, full);
    applyBrightness(ref, 60, half);
    const fullDelta = b.data[0]! - 100;
    const halfDelta = ref.data[0]! - 100;
    expect(Math.abs(fullDelta - halfDelta * 2)).toBeLessThanOrEqual(2); // rounding tolerance
  });
});

describe('compositeOver', () => {
  it('opaque foreground fully covers the background', () => {
    const bg = buf(1, 1, [0, 0, 255, 255]);
    const fg = buf(1, 1, [255, 0, 0, 255]);
    const out = compositeOver(bg, fg);
    expect([out.data[0], out.data[1], out.data[2], out.data[3]]).toEqual([255, 0, 0, 255]);
  });

  it('transparent foreground shows the background', () => {
    const bg = buf(1, 1, [0, 0, 255, 255]);
    const fg = buf(1, 1, [255, 0, 0, 0]);
    const out = compositeOver(bg, fg);
    expect([out.data[0], out.data[2]]).toEqual([0, 255]);
  });

  it('50% alpha blends halfway', () => {
    const bg = buf(1, 1, [0, 0, 0, 255]);
    const fg = buf(1, 1, [200, 200, 200, 128]); // ~50%
    const out = compositeOver(bg, fg);
    expect(out.data[0]).toBeGreaterThan(90);
    expect(out.data[0]).toBeLessThan(110);
  });

  it('throws on dimension mismatch', () => {
    expect(() => compositeOver(buf(2, 2, [0, 0, 0, 255]), buf(3, 3, [0, 0, 0, 255]))).toThrow();
  });

  it('output alpha is always opaque', () => {
    const out = compositeOver(buf(1, 1, [0, 0, 0, 0]), buf(1, 1, [0, 0, 0, 0]));
    expect(out.data[3]).toBe(255);
  });
});

describe('coverFitRect', () => {
  it('crops a wide source into a tall target (center crop)', () => {
    const r = coverFitRect(1920, 1080, 720, 1280);
    expect(r.sw).toBeCloseTo(1080 * (720 / 1280), 3);
    expect(r.sh).toBeCloseTo(1080, 3);
    expect(r.sx).toBeCloseTo((1920 - r.sw) / 2, 3);
    expect(r.sy).toBeCloseTo(0, 3);
  });

  it('identity for matching dimensions', () => {
    const r = coverFitRect(800, 600, 800, 600);
    expect(r).toEqual({ sx: 0, sy: 0, sw: 800, sh: 600 });
  });

  it('never samples outside the source', () => {
    const r = coverFitRect(100, 500, 500, 100);
    expect(r.sx).toBeGreaterThanOrEqual(0);
    expect(r.sy).toBeGreaterThanOrEqual(0);
    expect(r.sx + r.sw).toBeLessThanOrEqual(100.001);
    expect(r.sy + r.sh).toBeLessThanOrEqual(500.001);
  });
});

describe('shapeAiMask', () => {
  const mask = (...alphas: number[]) => {
    const data = new Uint8ClampedArray(alphas.length * 4);
    alphas.forEach((a, i) => (data[i * 4 + 3] = a));
    return data;
  };

  it('preserves the 0 and 255 endpoints at any settings', () => {
    const d = mask(0, 255);
    shapeAiMask(d, 100, 0);
    expect(d[3]).toBe(0);
    expect(d[7]).toBe(255);
  });

  it('strength 0 tightens: low-confidence pixels drop out', () => {
    const d = mask(64); // uncertain region
    shapeAiMask(d, 50, 0);
    // gamma p=3: (64/255)³ ≈ 0.016 → contrast k=2.75 → 0.5 + (0.016−0.5)×2.75 < 0 → 0
    expect(d[3]).toBe(0);
  });

  it('strength 100 solidifies: mid-confidence pixels become opaque', () => {
    const d = mask(128);
    shapeAiMask(d, 50, 100);
    // gamma p=⅓: (128/255)^⅓ ≈ 0.79 → contrast k=2.75 → 0.5 + 0.29×2.75 > 1 → 255
    expect(d[3]).toBe(255);
  });

  it('sharpness 0 keeps a soft mid-band; sharpness 100 pushes values apart', () => {
    const soft = mask(96);
    shapeAiMask(soft, 0, 50); // k = 1 → mask untouched (raw softness kept)
    const crisp = mask(96);
    shapeAiMask(crisp, 100, 50); // k = 4.5 → hard contrast
    expect(crisp[3]).toBeLessThan(soft[3]);
    expect(soft[3]).toBe(96); // sharpness 0 is a no-op at neutral strength
  });
});