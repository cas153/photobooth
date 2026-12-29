/**
 * Sticker model + pure state operations. EditorScreen holds the state via the
 * useStickers hook; these functions keep the model testable and independent
 * of Konva/DOM.
 */

export interface StickerItem {
  id: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface StickerSpec {
  url: string;
  photoWidth: number;
  photoHeight: number;
  /** width / height of the sticker image (default 1). */
  aspect: number;
}

/** Create a sticker centered on the photo at 22% of its width. */
export function createSticker(spec: StickerSpec): StickerItem {
  const width = spec.photoWidth * 0.22;
  const height = width / (spec.aspect || 1);
  return {
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    url: spec.url,
    x: spec.photoWidth / 2,
    y: spec.photoHeight / 2,
    width,
    height,
    rotation: 0,
  };
}

export function updateSticker(stickers: StickerItem[], id: string, patch: Partial<StickerItem>): StickerItem[] {
  return stickers.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

export function removeSticker(stickers: StickerItem[], id: string): StickerItem[] {
  return stickers.filter((s) => s.id !== id);
}
