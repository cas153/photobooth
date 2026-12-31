/**
 * Editor photo processing: background + cached mask + filter/brightness
 * compose. Re-runs when the raw frame, background choice, mode, filter, or
 * look changes.
 */

import { useEffect, useState } from 'react';
import type { BackgroundItem, BackgroundMode } from '@boothstack/shared';
import type { FilterId } from '../lib/pipeline';
import { composePhoto } from '../lib/process';
import { processOptions, type LookSettings } from '../lib/look';
import { getCachedBackground, getCachedMask } from '../lib/photo-cache';

export interface EditorPhotoInput {
  raw: HTMLCanvasElement | null;
  mode: BackgroundMode;
  backgroundId: string;
  backgrounds: BackgroundItem[];
  filter: FilterId;
  look: LookSettings;
}

export interface EditorPhotoOutput {
  photo: HTMLCanvasElement | null;
  processing: boolean;
  aiUnavailable: boolean;
}

export function useEditorPhoto({
  raw,
  mode,
  backgroundId,
  backgrounds,
  filter,
  look,
}: EditorPhotoInput): EditorPhotoOutput {
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [aiUnavailable, setAiUnavailable] = useState(false);

  useEffect(() => {
    if (!raw) return;
    let cancelled = false;
    const run = async () => {
      setProcessing(true);
      try {
        const bg = backgroundId !== 'none' ? backgrounds.find((b) => b.id === backgroundId) : undefined;
        const background = bg ? await getCachedBackground(bg.url) : null;
        const mask = await getCachedMask(raw, {
          mode,
          keyColor: look.keyColor,
          tolerance: look.tolerance,
          softness: look.softness,
          aiSharpness: look.aiSharpness,
          aiStrength: look.aiStrength,
        });
        if (cancelled) return;
        setAiUnavailable(mode === 'ai' && mask === null);
        const out = composePhoto(
          raw,
          mask,
          processOptions({
            mode: mask ? mode : 'none',
            background,
            look,
            filter,
          }),
        );
        if (!cancelled) setPhoto(out);
      } catch (err) {
        console.error('[editor] processing failed:', err);
      } finally {
        if (!cancelled) setProcessing(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [raw, mode, backgroundId, backgrounds, filter, look]);

  return { photo, processing, aiUnavailable };
}
