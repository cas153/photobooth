// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig, type PublicConfig } from '@boothstack/shared';
import { CameraScreen } from '../src/components/CameraScreen';
import type { BoothState } from '../src/App';
import { openCamera, captureFrame } from '../src/lib/camera';
import { playBeep, playShutter } from '../src/lib/sound';

vi.mock('../src/lib/camera', () => ({
  openCamera: vi.fn(),
  captureFrame: vi.fn(() => document.createElement('canvas')),
}));

vi.mock('../src/lib/process', () => ({
  computeMask: async () => null,
  composePhoto: (source: HTMLCanvasElement) => source,
  loadImageCached: async () => null,
}));

vi.mock('../src/lib/sound', () => ({
  playBeep: vi.fn(),
  playShutter: vi.fn(),
  unlockAudio: vi.fn(),
}));

vi.mock('../src/lib/api', () => ({
  api: { getBackdrops: async () => [] },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const fakeSession = {
  stream: {} as MediaStream,
  device: {
    id: 'cam1',
    kind: 'uvc' as const,
    label: 'Test Camera',
    capabilities: { preview: true, stills: true },
  },
  stop: vi.fn(),
};

function makeBooth(overrides: Partial<BoothState> = {}): BoothState {
  return {
    guestStage: 'camera',
    sessionId: 'test',
    seq: 0,
    rawCanvas: null,
    processedCanvas: null,
    photo: null,
    backdropId: 'none',
    cutoutMode: 'none',
    cameraEffect: 'none',
    cameraLabel: '',
    cameraId: '',
    template: null,
    rawPhotos: [],
    ...overrides,
  };
}

function makeConfig(behavior: Partial<PublicConfig['behavior']> = {}): PublicConfig {
  const base = defaultConfig();
  return {
    ...toPublicConfig(base),
    behavior: { ...base.behavior, ...behavior },
  };
}

function Harness({
  config,
  onCaptured,
}: {
  config: PublicConfig;
  onCaptured: (raw: HTMLCanvasElement, label: string, id: string) => void;
}) {
  const [booth, setBooth] = useState<BoothState>(() => makeBooth());
  if (booth.guestStage !== 'camera') return null;
  return createElement(CameraScreen, {
    config,
    booth,
    patchBooth: (patch) => setBooth((b) => ({ ...b, ...patch })),
    onBack: () => {},
    onCaptured: (raw, label, id) => {
      onCaptured(raw, label, id);
      setBooth((b) => ({ ...b, guestStage: 'editor', rawCanvas: raw }));
    },
  });
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function setVideoReady() {
  const video = container.querySelector('video') as HTMLVideoElement | null;
  if (video) {
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(openCamera).mockResolvedValue(fakeSession);
  vi.mocked(captureFrame).mockReturnValue(document.createElement('canvas'));
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined) as unknown as typeof HTMLMediaElement.prototype.play;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('CameraScreen auto-snap and countdown', () => {
  it('auto-snaps with a configured 5-4-3-2-1 countdown when enabled', async () => {
    const onCaptured = vi.fn();
    const config = makeConfig({ autoSnap: true, countdownSeconds: 5 });

    await act(async () => {
      root.render(createElement(Harness, { config, onCaptured }));
      await flush();
    });

    expect(openCamera).toHaveBeenCalledTimes(1);
    const shutter = container.querySelector('.shutter') as HTMLButtonElement | null;
    expect(shutter).not.toBeNull();
    expect(shutter!.disabled).toBe(true);
    expect(container.querySelector('.countdown-number')?.textContent).toBe('5');

    for (const expected of ['4', '3', '2', '1']) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(container.querySelector('.countdown-number')?.textContent).toBe(expected);
    }

    setVideoReady();
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(onCaptured).toHaveBeenCalledTimes(1);
    expect(vi.mocked(playBeep).mock.calls.map((c) => c[0])).toEqual([5, 4, 3, 2, 1]);
    expect(vi.mocked(playShutter)).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.countdown-number')).toBeNull();
  });

  it('uses the configured 3-2-1 countdown for a manual shutter press', async () => {
    const onCaptured = vi.fn();
    const config = makeConfig({ autoSnap: false, countdownSeconds: 3 });

    await act(async () => {
      root.render(createElement(Harness, { config, onCaptured }));
      await flush();
    });

    expect(container.querySelector('.countdown-number')).toBeNull();
    const shutter = container.querySelector('.shutter') as HTMLButtonElement | null;
    expect(shutter).not.toBeNull();
    expect(shutter!.disabled).toBe(false);

    await act(async () => {
      shutter!.click();
      await flush();
    });
    expect(container.querySelector('.countdown-number')?.textContent).toBe('3');

    for (const expected of ['2', '1']) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(container.querySelector('.countdown-number')?.textContent).toBe(expected);
    }

    setVideoReady();
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(onCaptured).toHaveBeenCalledTimes(1);
    expect(vi.mocked(playBeep).mock.calls.map((c) => c[0])).toEqual([3, 2, 1]);
    expect(vi.mocked(playShutter)).toHaveBeenCalledTimes(1);
  });
});
