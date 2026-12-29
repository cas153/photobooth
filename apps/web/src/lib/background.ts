/**
 * Background selection rules — one source of truth for the rule shared by the
 * session start, the camera screen picker, and the editor toolbar:
 *
 *   - no background → no masking
 *   - a background image → AI cutout when enabled and the admin default says
 *     so, otherwise chroma key
 */

import type { BackgroundMode, BehaviorConfig } from '@photobooth/shared';

export interface BackgroundSelection {
  backgroundId: string;
  mode: BackgroundMode;
}

/** Cutout mode implied by choosing `backgroundId` under the current behavior. */
export function resolveBackgroundMode(behavior: BehaviorConfig, backgroundId: string): BackgroundMode {
  if (backgroundId === 'none') return 'none';
  return behavior.aiSegmentationEnabled && behavior.defaultBackgroundMode === 'ai' ? 'ai' : 'chroma';
}

/** Selection (id + mode) for a guest-chosen background. */
export function selectBackground(behavior: BehaviorConfig, backgroundId: string): BackgroundSelection {
  return { backgroundId, mode: resolveBackgroundMode(behavior, backgroundId) };
}

/** Selection a new session starts with, derived from the admin defaults. */
export function defaultBackgroundSelection(behavior: BehaviorConfig): BackgroundSelection {
  const backgroundId = behavior.defaultBackgroundId || 'none';
  return selectBackground(behavior, backgroundId);
}
