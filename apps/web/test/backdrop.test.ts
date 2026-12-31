import { describe, expect, it } from 'vitest';
import { defaultConfig, type BehaviorConfig } from '@boothstack/shared';
import {
  defaultBackdropSelection,
  resolveCutoutMode,
  selectBackdrop,
} from '../src/lib/backdrop';

function baseBehavior(): BehaviorConfig {
  return defaultConfig().behavior;
}

describe('resolveCutoutMode', () => {
  it('turns Cutout off when no Backdrop is selected', () => {
    const behavior = { ...baseBehavior(), aiSegmentationEnabled: true, defaultCutoutMode: 'ai' as const };
    expect(resolveCutoutMode(behavior, 'none')).toBe('none');
  });

  it('uses chroma key when AI Cutout is disabled', () => {
    const behavior = { ...baseBehavior(), aiSegmentationEnabled: false, defaultCutoutMode: 'ai' as const };
    expect(resolveCutoutMode(behavior, 'party/balloon-wall')).toBe('chroma');
  });

  it('uses AI Cutout only when enabled and the admin default is AI', () => {
    const behavior = { ...baseBehavior(), aiSegmentationEnabled: true, defaultCutoutMode: 'ai' as const };
    expect(resolveCutoutMode(behavior, 'party/balloon-wall')).toBe('ai');
  });

  it('keeps chroma key when the admin default is chroma even with AI enabled', () => {
    const behavior = { ...baseBehavior(), aiSegmentationEnabled: true, defaultCutoutMode: 'chroma' as const };
    expect(resolveCutoutMode(behavior, 'party/balloon-wall')).toBe('chroma');
  });
});

describe('selectBackdrop', () => {
  it('returns the chosen Backdrop id and its implied Cutout mode', () => {
    const behavior = { ...baseBehavior(), aiSegmentationEnabled: true, defaultCutoutMode: 'ai' as const };
    expect(selectBackdrop(behavior, 'party/balloon-wall')).toEqual({
      backdropId: 'party/balloon-wall',
      cutoutMode: 'ai',
    });
    expect(selectBackdrop(behavior, 'none')).toEqual({ backdropId: 'none', cutoutMode: 'none' });
  });
});

describe('defaultBackdropSelection', () => {
  it('starts a session with the admin default Backdrop and matching Cutout mode', () => {
    const behavior = {
      ...baseBehavior(),
      defaultBackdropId: 'party/balloon-wall',
      aiSegmentationEnabled: true,
      defaultCutoutMode: 'ai' as const,
    };
    expect(defaultBackdropSelection(behavior)).toEqual({
      backdropId: 'party/balloon-wall',
      cutoutMode: 'ai',
    });
  });

  it('falls back to no Backdrop when the admin default is empty', () => {
    const behavior = { ...baseBehavior(), defaultBackdropId: '', defaultCutoutMode: 'ai' as const };
    expect(defaultBackdropSelection(behavior)).toEqual({ backdropId: 'none', cutoutMode: 'none' });
  });
});
