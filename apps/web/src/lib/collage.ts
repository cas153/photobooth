/**
 * Photo collage template helpers + canvas composition.
 *
 * A collage template places 1–5 captured photos into rectangles on a
 * background base image, then draws foreground frame images on top. The
 * capture/composition logic is pure enough to unit-test the coordinate math
 * (slotRect / fitRect / collageProgress) while the actual canvas composition
 * runs in the browser.
 */

import type {
  CollageForeground,
  CollagePhotoSlot,
  CollageTemplate,
  ThemeAsset,
} from '@photobooth/shared';
import { computeMask } from './process';
import { loadImageCached } from './process';
import { applyFilter, type FilterId, type PixelBuf } from './pipeline';

export interface CollageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CollageOptions {
  mode: 'none' | 'chroma' | 'ai';
  keyColor: string;
  tolerance: number;
  softness: number;
  aiSharpness: number;
  aiStrength: number;
  /** Filter applied to each camera snapshot before it is placed in its slot. */
  filter?: FilterId;
}

/** Convert a template slot rectangle to x/y/w/h. */
export function slotRect(slot: CollagePhotoSlot): CollageRect {
  return {
    x: slot.x1,
    y: slot.y1,
    w: slot.x2 - slot.x1,
    h: slot.y2 - slot.y1,
  };
}

/**
 * Source crop rectangle for fitting a source image into a destination box.
 * `cover` crops to fill (center); `contain` letterboxes.
 */
export function fitRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fit: 'cover' | 'contain' = 'cover',
): { sx: number; sy: number; sw: number; sh: number } {
  if (fit === 'contain') {
    // The whole source is used; the caller centers it in the destination.
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  return {
    sx: (srcW - sw) / 2,
    sy: (srcH - sh) / 2,
    sw,
    sh,
  };
}

/** Capture progress for a template: complete once every photo slot is filled. */
export function collageProgress(
  template: CollageTemplate,
  capturedCount: number,
): { complete: boolean; nextSlot: number; total: number } {
  const total = template.photos.length;
  const nextSlot = Math.min(capturedCount, total);
  return { complete: capturedCount >= total, nextSlot, total };
}

/** Filter a list of templates to those enabled in the event's config. */
export function activeCollages(
  templates: CollageTemplate[],
  activeIds: string[],
): CollageTemplate[] {
  if (activeIds.length === 0) return [];
  const enabled = new Set(activeIds);
  return templates.filter((t) => enabled.has(t.id));
}

/**
 * Resolve the templates a guest may pick. Explicit active ids win; otherwise
 * the active theme pack enables all of its templates.
 */
export function resolveActiveCollages(
  templates: CollageTemplate[],
  activeIds: string[],
  activeThemePackId: string,
): CollageTemplate[] {
  if (activeIds.length > 0) {
    return templates.filter(
      (t) => activeIds.includes(t.id) && (!activeThemePackId || t.packId === activeThemePackId),
    );
  }
  if (activeThemePackId) {
    return templates.filter((t) => t.packId === activeThemePackId);
  }
  return [];
}

/** Flatten theme pack collages into a single list. */
export function allCollages(themes: { collages: CollageTemplate[] }[]): CollageTemplate[] {
  return themes.flatMap((theme) => theme.collages);
}

/** Convert a theme pack's sticker assets to the editor's sticker shape. */
export function themeStickers(theme: { id: string; name: string; stickers: ThemeAsset[] }) {
  return {
    id: theme.id,
    name: theme.name,
    stickers: theme.stickers.map((s) => ({ id: `${theme.id}/${s.id}`, name: s.name, url: s.url })),
  };
}

const maskCache = new WeakMap<HTMLCanvasElement, Map<string, Uint8ClampedArray | null>>();

async function getCollageMask(raw: HTMLCanvasElement, opts: CollageOptions): Promise<Uint8ClampedArray | null> {
  if (opts.mode === 'none') return null;
  const key = [opts.mode, opts.keyColor, opts.tolerance, opts.softness, opts.aiSharpness, opts.aiStrength].join('|');
  let perCanvas = maskCache.get(raw);
  if (!perCanvas) {
    perCanvas = new Map();
    maskCache.set(raw, perCanvas);
  }
  if (perCanvas.has(key)) return perCanvas.get(key) ?? null;
  const mask = await computeMask(raw, {
    mode: opts.mode,
    background: null,
    keyColor: opts.keyColor,
    tolerance: opts.tolerance,
    softness: opts.softness,
    aiSharpness: opts.aiSharpness,
    aiStrength: opts.aiStrength,
    filter: 'none',
    brightness: 0,
  });
  perCanvas.set(key, mask);
  return mask;
}

function maskPhoto(raw: HTMLCanvasElement, mask: Uint8ClampedArray | null, filter: FilterId = 'none'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = raw.width;
  canvas.height = raw.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(raw, 0, 0);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  if (mask) {
    for (let i = 3; i < data.length; i += 4) {
      data[i] = mask[i] ?? data[i]!;
    }
  }
  if (filter !== 'none') {
    const buf: PixelBuf = { data, width: canvas.width, height: canvas.height };
    applyFilter(buf, filter);
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function drawPhotoIntoSlot(
  ctx: CanvasRenderingContext2D,
  photo: HTMLCanvasElement,
  slot: CollagePhotoSlot,
): void {
  const { x, y, w, h } = slotRect(slot);
  const fit = slot.fit ?? 'cover';
  if (fit === 'contain') {
    const scale = Math.min(w / photo.width, h / photo.height);
    const dw = photo.width * scale;
    const dh = photo.height * scale;
    ctx.drawImage(photo, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const { sx, sy, sw, sh } = fitRect(photo.width, photo.height, w, h, 'cover');
    ctx.drawImage(photo, sx, sy, sw, sh, x, y, w, h);
  }
}

function drawForeground(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  fg: CollageForeground,
): void {
  const x = fg.x1;
  const y = fg.y1;
  const w = fg.x2 - fg.x1;
  const h = fg.y2 - fg.y1;
  const { sx, sy, sw, sh } = fitRect(img.naturalWidth, img.naturalHeight, w, h, 'cover');
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Compose captured raw photos into the template's background base image.
 * Each photo's person cutout is extracted with `computeMask` (chroma/AI) and
 * drawn into its slot; foreground frames are drawn last.
 */
export async function composeCollage(
  template: CollageTemplate,
  rawPhotos: HTMLCanvasElement[],
  opts: CollageOptions,
): Promise<HTMLCanvasElement> {
  const bg = await loadImageCached(template.background.url);
  const canvas = document.createElement('canvas');
  canvas.width = template.background.width;
  canvas.height = template.background.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);

  for (let i = 0; i < template.photos.length; i++) {
    const raw = rawPhotos[i];
    if (!raw) continue;
    const mask = await getCollageMask(raw, opts);
    const masked = maskPhoto(raw, mask, opts.filter ?? 'none');
    drawPhotoIntoSlot(ctx, masked, template.photos[i]!);
  }

  for (const fg of template.foregrounds) {
    try {
      const img = await loadImageCached(fg.url);
      drawForeground(ctx, img, fg);
    } catch (err) {
      console.warn('[collage] failed to load foreground:', fg.url, err);
    }
  }

  return canvas;
}
