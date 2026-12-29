/**
 * Guest-session state shared by the booth screens. Extracted from App so
 * components depend on a typed module, not on the composition root.
 */

import type { BackgroundMode, StoredPhoto } from '@photobooth/shared';
import type { FilterId } from './pipeline';

export type BoothStage = 'attract' | 'camera' | 'editor' | 'save';

export interface BoothState {
  stage: BoothStage;
  sessionId: string;
  seq: number;
  /** Raw captured frame (source for re-processing). */
  rawCanvas: HTMLCanvasElement | null;
  /** Processed photo (background/filter applied). */
  processedCanvas: HTMLCanvasElement | null;
  /** Server-stored photo (set once uploaded on the save screen). */
  photo: StoredPhoto | null;
  backgroundId: string; // 'none' | background id
  mode: BackgroundMode;
  filter: FilterId;
  cameraLabel: string;
  cameraId: string;
}

export function createInitialBooth(overrides: Partial<BoothState> = {}): BoothState {
  return {
    stage: 'attract',
    sessionId: crypto.randomUUID(),
    seq: 0,
    rawCanvas: null,
    processedCanvas: null,
    photo: null,
    backgroundId: 'none',
    mode: 'none',
    filter: 'none',
    cameraLabel: '',
    cameraId: '',
    ...overrides,
  };
}

export const initialBooth: BoothState = createInitialBooth();
