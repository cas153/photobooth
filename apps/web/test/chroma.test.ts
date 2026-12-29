import { describe, it, expect } from 'vitest';
import { chromaKey, chromaDistance, chromaCoverage, hexToRgb } from '../src/lib/chroma';

const GREEN: [number, number, number] = [0, 177, 64]; // #00b140

function px(r: number, g: number, b: number, a = 255): Uint8ClampedArray {
  return new Uint8ClampedArray([r, g, b, a]);
}

describe('hexToRgb', () => {
  it('parses 6-digit and 3-digit hex', () => {
    expect(hexToRgb('#00b140')).toEqual([0, 177, 64]);
    expect(hexToRgb('00b140')).toEqual([0, 177, 64]);
    expect(hexToRgb('#f00')).toEqual([255, 0, 0]);
  });

  it('rejects malformed input', () => {
    expect(() => hexToRgb('nope')).toThrow();
    expect(() => hexToRgb('#12345')).toThrow();
  });
});

describe('chromaDistance', () => {
  it('is 0 for the key color itself', () => {
    expect(chromaDistance(0, 177, 64, GREEN)).toBeCloseTo(0, 6);
  });

  it('is larger for farther colors', () => {
    const nearGreen = chromaDistance(20, 160, 80, GREEN);
    const far = chromaDistance(240, 200, 180, GREEN); // skin-ish
    expect(nearGreen).toBeLessThan(far);
  });

  it('stays within [0,1]', () => {
    for (const [r, g, b] of [[0, 0, 0], [255, 255, 255], [255, 0, 255], [0, 255, 0]] as const) {
      const d = chromaDistance(r, g, b, GREEN);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('chromaCoverage', () => {
  it('is 1 when every pixel is the key color', () => {
    const data = new Uint8ClampedArray([0, 177, 64, 255, 0, 177, 64, 255]);
    expect(chromaCoverage(data, GREEN)).toBe(1);
  });

  it('is 0 for colors far from the key', () => {
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]);
    expect(chromaCoverage(data, GREEN)).toBe(0);
  });

  it('returns 0 for an empty buffer', () => {
    expect(chromaCoverage(new Uint8ClampedArray(0), GREEN)).toBe(0);
  });

  it('respects the maxDistance threshold', () => {
    // Near-key gray is within 0.15 of a gray key, but skin is only within a
    // wider threshold (distance ~0.215), and saturated red is farther still.
    const gray: [number, number, number] = [171, 183, 183];
    const data = new Uint8ClampedArray([
      171, 183, 183, 255, // exact key
      175, 187, 187, 255, // slightly noisy key
      232, 185, 138, 255, // skin (~0.215)
      255, 0, 0, 255,     // red prop (~0.921)
    ]);
    expect(chromaCoverage(data, gray, 0.15)).toBeCloseTo(2 / 4, 6);
    expect(chromaCoverage(data, gray, 0.5)).toBeCloseTo(3 / 4, 6);
  });
});

describe('chromaKey', () => {
  it('keys out pure backdrop pixels (alpha → 0)', () => {
    const data = px(0, 177, 64);
    chromaKey(data, { keyColor: GREEN, tolerance: 0.35 });
    expect(data[3]).toBe(0);
  });

  it('keeps skin-tone pixels (alpha stays 255)', () => {
    const data = px(231, 193, 137);
    chromaKey(data, { keyColor: GREEN, tolerance: 0.35 });
    expect(data[3]).toBe(255);
  });

  it('keeps white and black', () => {
    const white = px(255, 255, 255);
    chromaKey(white, { keyColor: GREEN, tolerance: 0.35 });
    expect(white[3]).toBe(255);
    const black = px(0, 0, 0);
    chromaKey(black, { keyColor: GREEN, tolerance: 0.35 });
    expect(black[3]).toBe(255);
  });

  it('tolerance widens the keyed range', () => {
    const nearKey = px(30, 150, 80); // slightly off-green
    const loose = new Uint8ClampedArray(nearKey);
    const tight = new Uint8ClampedArray(nearKey);
    chromaKey(loose, { keyColor: GREEN, tolerance: 0.5 });
    chromaKey(tight, { keyColor: GREEN, tolerance: 0.05 });
    expect(loose[3]).toBeLessThan(tight[3]);
  });

  it('produces partial alpha in the softness ramp', () => {
    // A pale-greenish pixel just past the tolerance edge lands between 0–255.
    const data = px(150, 190, 120);
    chromaKey(data, { keyColor: GREEN, tolerance: 0.35, softness: 0.4 });
    expect(data[3]).toBeGreaterThan(0);
    expect(data[3]).toBeLessThan(255);
  });

  it('suppresses green spill on partially keyed pixels', () => {
    // Greenish pixel (green channel dominant) near the key edge.
    const data = px(190, 210, 170);
    const before = data[1]!;
    chromaKey(data, { keyColor: GREEN, tolerance: 0.5, softness: 0.3, spill: 0.8 });
    expect(data[3]).toBeLessThan(255); // partially keyed
    expect(data[1]).toBeLessThanOrEqual(before); // green pulled down
    // RGB of fully-kept pixels must not be touched:
    const kept = px(231, 193, 137);
    chromaKey(kept, { keyColor: GREEN, tolerance: 0.35, spill: 0.8 });
    expect([kept[0], kept[1], kept[2]]).toEqual([231, 193, 137]);
  });

  it('processes multi-pixel buffers in place', () => {
    const data = new Uint8ClampedArray([
      0, 177, 64, 255, // backdrop → keyed
      231, 193, 137, 255, // skin → kept
      0, 177, 64, 255, // backdrop → keyed
    ]);
    chromaKey(data, { keyColor: GREEN, tolerance: 0.35 });
    expect([data[3], data[7], data[11]]).toEqual([0, 255, 0]);
  });
});