/** Loads the selected background image (cached by URL) for live previews. */

import { useEffect, useState } from 'react';
import type { BackgroundItem } from '@boothstack/shared';
import { loadImageCached } from '../lib/process';

export interface UseBackgroundImageOptions {
  backgrounds: BackgroundItem[];
  id: string;
}

export function useBackgroundImage({ backgrounds, id }: UseBackgroundImageOptions): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const bg = backgrounds.find((b) => b.id === id);
    if (!bg) {
      setImage(null);
      return;
    }
    loadImageCached(bg.url)
      .then((img) => {
        if (!cancelled) setImage(img);
      })
      .catch(() => {
        if (!cancelled) setImage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [backgrounds, id]);

  return image;
}
