/**
 * The booth's global "look" — foreground brightness and cutout edge tuning.
 * Admin-owned (config.behavior), applied to every photo. Components convert
 * the behavior config into a normalized `LookSettings` here so defaults live
 * in exactly one place.
 */

import type { BackgroundMode, BehaviorConfig } from '@photobooth/shared';
import type { FilterId } from './pipeline';
import type { ProcessOptions } from './process';

export interface LookSettings {
  brightness: number;
  keyColor: string;
  tolerance: number;
  softness: number;
  aiSharpness: number;
  aiStrength: number;
}

export const DEFAULT_LOOK: LookSettings = {
  brightness: 0,
  keyColor: '#00b140',
  tolerance: 0.35,
  softness: 0.15,
  aiSharpness: 50,
  aiStrength: 70,
};

/** Normalize a behavior config into look settings (fills missing defaults). */
export function lookFromBehavior(behavior: Partial<BehaviorConfig>): LookSettings {
  return {
    brightness: behavior.brightness ?? DEFAULT_LOOK.brightness,
    keyColor: behavior.chromaKeyColor ?? DEFAULT_LOOK.keyColor,
    tolerance: behavior.chromaTolerance ?? DEFAULT_LOOK.tolerance,
    softness: behavior.chromaSoftness ?? DEFAULT_LOOK.softness,
    aiSharpness: behavior.aiEdgeSharpness ?? DEFAULT_LOOK.aiSharpness,
    aiStrength: behavior.aiEdgeStrength ?? DEFAULT_LOOK.aiStrength,
  };
}

/** Build the processing pipeline options from a look + mode/background/filter. */
export function processOptions(input: {
  mode: BackgroundMode;
  background: HTMLImageElement | null;
  look: LookSettings;
  filter?: FilterId;
}): ProcessOptions {
  return {
    mode: input.mode,
    background: input.background,
    keyColor: input.look.keyColor,
    tolerance: input.look.tolerance,
    softness: input.look.softness,
    aiSharpness: input.look.aiSharpness,
    aiStrength: input.look.aiStrength,
    filter: input.filter ?? 'none',
    brightness: input.look.brightness,
  };
}
