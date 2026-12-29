/** Fits the photo into its container and tracks resize (native-res Konva stage). */

import { useEffect, useState, type RefObject } from 'react';

export interface StageSize {
  w: number;
  h: number;
}

export function useStageSize(containerRef: RefObject<HTMLDivElement | null>, photo: HTMLCanvasElement | null): StageSize {
  const [stageSize, setStageSize] = useState<StageSize>({ w: 0, h: 0 });

  useEffect(() => {
    if (!photo) return;
    const el = containerRef.current;
    if (!el) return;
    const fit = () => {
      const cs = getComputedStyle(el);
      const availW = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const availH = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const scale = Math.min(availW / photo.width, availH / photo.height, 1);
      setStageSize({ w: Math.max(1, photo.width * scale), h: Math.max(1, photo.height * scale) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, photo]);

  return stageSize;
}
