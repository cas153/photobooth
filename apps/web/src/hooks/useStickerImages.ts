/** Loads sticker images referenced by the current sticker list. */

import { useEffect, useState } from 'react';
import type { StickerItem } from '../lib/stickers';
import { loadImage } from '../lib/process';

export function useStickerImages(stickers: StickerItem[]): Map<string, HTMLImageElement> {
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const missing = [...new Set(stickers.map((s) => s.url))].filter((u) => !images.has(u));
    if (missing.length === 0) return;
    void (async () => {
      const loaded = new Map(images);
      await Promise.all(
        missing.map(async (url) => {
          try {
            loaded.set(url, await loadImage(url));
          } catch (err) {
            console.warn('[editor] sticker failed to load:', url, err);
          }
        }),
      );
      if (!cancelled) setImages(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [stickers, images]);

  return images;
}
