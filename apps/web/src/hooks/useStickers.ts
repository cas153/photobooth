/** Sticker state controller: add/select/update/remove backed by pure model ops. */

import { useCallback, useState } from 'react';
import { createSticker, removeSticker as removeStickerItem, updateSticker as updateStickerItem, type StickerItem } from '../lib/stickers';

export interface StickerController {
  stickers: StickerItem[];
  selectedId: string | null;
  selected: StickerItem | null;
  select: (id: string | null) => void;
  add: (url: string, photoWidth: number, photoHeight: number, aspect: number) => void;
  update: (id: string, patch: Partial<StickerItem>) => void;
  remove: (id: string) => void;
}

export function useStickers(): StickerController {
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = stickers.find((s) => s.id === selectedId) ?? null;

  const add = useCallback((url: string, photoWidth: number, photoHeight: number, aspect: number) => {
    const sticker = createSticker({ url, photoWidth, photoHeight, aspect });
    setStickers((prev) => [...prev, sticker]);
    setSelectedId(sticker.id);
  }, []);

  const update = useCallback((id: string, patch: Partial<StickerItem>) => {
    setStickers((prev) => updateStickerItem(prev, id, patch));
  }, []);

  const remove = useCallback((id: string) => {
    setStickers((prev) => removeStickerItem(prev, id));
    setSelectedId((cur) => (cur === id ? null : cur));
  }, []);

  return { stickers, selectedId, selected, select: setSelectedId, add, update, remove };
}
