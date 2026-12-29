import { describe, it, expect } from 'vitest';
import { validateCollageTemplate, type CollageTemplate } from '@photobooth/shared';
import {
  activeCollages,
  collageProgress,
  fitRect,
  resolveActiveCollages,
  slotRect,
} from '../src/lib/collage';

function template(id: string, packId: string, photoCount: number): CollageTemplate {
  return {
    id,
    name: id,
    packId,
    background: {
      id: 'bg',
      file: 'backgrounds/bg.svg',
      url: '/themes/x/backgrounds/bg.svg',
      width: 1200,
      height: 1800,
    },
    photos: Array.from({ length: photoCount }, (_, i) => ({
      x1: i * 100,
      y1: i * 100,
      x2: i * 100 + 200,
      y2: i * 100 + 300,
      fit: 'cover' as const,
    })),
    foregrounds: [],
  };
}

describe('collage geometry', () => {
  it('converts a slot rectangle to x/y/w/h', () => {
    const rect = slotRect({ x1: 100, y1: 200, x2: 400, y2: 700 });
    expect(rect).toEqual({ x: 100, y: 200, w: 300, h: 500 });
  });

  it('cover-fit crops the source to fill the destination', () => {
    const r = fitRect(1280, 720, 600, 900, 'cover');
    expect(r.sw).toBeCloseTo(480);
    expect(r.sh).toBeCloseTo(720);
    expect(r.sx).toBeCloseTo(400);
    expect(r.sy).toBeCloseTo(0);
  });

  it('contain-fit keeps the whole source', () => {
    const r = fitRect(1280, 720, 600, 900, 'contain');
    expect(r.sw).toBeCloseTo(1280);
    expect(r.sh).toBeCloseTo(720);
    expect(r.sx).toBeCloseTo(0);
    expect(r.sy).toBeCloseTo(0);
  });
});

describe('collage progress', () => {
  it('requires one capture for a 1-photo template', () => {
    const t = template('one', 'wedding', 1);
    expect(collageProgress(t, 0)).toEqual({ complete: false, nextSlot: 0, total: 1 });
    expect(collageProgress(t, 1)).toEqual({ complete: true, nextSlot: 1, total: 1 });
  });

  it('requires every slot for a 3-photo template', () => {
    const t = template('three', 'wedding', 3);
    expect(collageProgress(t, 2).complete).toBe(false);
    expect(collageProgress(t, 3).complete).toBe(true);
  });

  it('supports up to 5 photos', () => {
    const t = template('five', 'party', 5);
    expect(collageProgress(t, 4).complete).toBe(false);
    expect(collageProgress(t, 5).complete).toBe(true);
  });
});

describe('active template resolution', () => {
  const templates = [
    template('wedding-classic-3', 'wedding', 3),
    template('wedding-portrait-1', 'wedding', 1),
    template('party-collage-5', 'party', 5),
  ];

  it('filters by explicit active template ids', () => {
    expect(activeCollages(templates, ['wedding-classic-3']).map((t) => t.id)).toEqual([
      'wedding-classic-3',
    ]);
    expect(activeCollages(templates, [])).toEqual([]);
  });

  it('enables all templates in the active pack when no ids are listed', () => {
    expect(resolveActiveCollages(templates, [], 'wedding').map((t) => t.id)).toEqual([
      'wedding-classic-3',
      'wedding-portrait-1',
    ]);
  });

  it('combines explicit ids with the active pack filter', () => {
    expect(resolveActiveCollages(templates, ['party-collage-5'], 'wedding')).toEqual([]);
    expect(resolveActiveCollages(templates, ['party-collage-5'], '')).toEqual([templates[2]]);
  });

  it('returns none when neither active ids nor a pack is set', () => {
    expect(resolveActiveCollages(templates, [], '')).toEqual([]);
  });
});

describe('validateCollageTemplate', () => {
  it('accepts a valid 1–5 photo template', () => {
    const t = template('valid', 'wedding', 3);
    expect(validateCollageTemplate(t)).toEqual([]);
  });

  it('rejects more than 5 photo slots', () => {
    const t = template('too-many', 'wedding', 6);
    expect(validateCollageTemplate(t).join(';')).toContain('1–5');
  });

  it('rejects out-of-bounds photo rectangles', () => {
    const t = template('oob', 'wedding', 1);
    t.photos[0] = { x1: 1100, y1: 0, x2: 1300, y2: 200 };
    expect(validateCollageTemplate(t).join(';')).toContain('outside the background bounds');
  });

  it('rejects inverted rectangles', () => {
    const t = template('inverted', 'wedding', 1);
    t.photos[0] = { x1: 400, y1: 400, x2: 300, y2: 500 };
    expect(validateCollageTemplate(t).join(';')).toContain('x1<x2');
  });
});
