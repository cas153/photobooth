/**
 * Backdrop selection rules — one source of truth for the rule shared by the
 * session start, the camera screen picker, and the editor toolbar:
 *
 *   - no Backdrop → no Cutout
 *   - a Backdrop image → AI Cutout when enabled and the admin default says
 *     so, otherwise chroma key
 */

import type { BehaviorConfig, CutoutMode } from '@boothstack/shared';

/** Backdrop id plus the Cutout mode implied by it. */
export interface BackdropSelection {
  backdropId: string;
  cutoutMode: CutoutMode;
}

/** Cutout mode implied by choosing `backdropId` under the current behavior. */
export function resolveCutoutMode(behavior: BehaviorConfig, backdropId: string): CutoutMode {
  if (backdropId === 'none') return 'none';
  return behavior.aiSegmentationEnabled && behavior.defaultCutoutMode === 'ai' ? 'ai' : 'chroma';
}

/** Selection (id + Cutout mode) for a guest-chosen Backdrop. */
export function selectBackdrop(behavior: BehaviorConfig, backdropId: string): BackdropSelection {
  return { backdropId, cutoutMode: resolveCutoutMode(behavior, backdropId) };
}

/** Selection a new session starts with, derived from the admin defaults. */
export function defaultBackdropSelection(behavior: BehaviorConfig): BackdropSelection {
  const backdropId = behavior.defaultBackdropId || 'none';
  return selectBackdrop(behavior, backdropId);
}
