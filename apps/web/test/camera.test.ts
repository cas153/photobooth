// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  demoSource,
  isDemoMode,
  isSyntheticDemoForced,
  listCameras,
  openCamera,
  usesAutoCamera,
  webcamSource,
  type CameraSession,
} from '../src/lib/camera';

const realSession: CameraSession = {
  stream: {} as MediaStream,
  device: {
    id: 'real-cam',
    kind: 'uvc',
    label: 'Real Camera',
    capabilities: { preview: true, stills: true },
  },
  stop: vi.fn(),
};

const demoSession: CameraSession = {
  stream: {} as MediaStream,
  device: {
    id: 'demo',
    kind: 'uvc',
    label: 'Demo camera (synthetic)',
    capabilities: { preview: true, stills: true, maxStill: { w: 1280, h: 720 } },
  },
  stop: vi.fn(),
};

const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

function setQuery(search: string): void {
  window.history.replaceState({}, '', `/${search}`);
}

function mockEnumerateDevices(devices: MediaDeviceInfo[]): ReturnType<typeof vi.fn> {
  const enumerateDevices = vi.fn().mockResolvedValue(devices);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { enumerateDevices },
    configurable: true,
  });
  return enumerateDevices;
}

afterEach(() => {
  vi.restoreAllMocks();
  setQuery('');
  if (originalMediaDevices) {
    Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
  } else {
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  }
});

describe('demo camera selection', () => {
  it('forces synthetic only for explicit ?demo values other than event', () => {
    setQuery('');
    expect(isSyntheticDemoForced()).toBe(false);
    expect(isDemoMode()).toBe(false);

    setQuery('?demo=1');
    expect(isSyntheticDemoForced()).toBe(true);
    expect(isDemoMode()).toBe(true);

    setQuery('?demo=green');
    expect(isSyntheticDemoForced()).toBe(true);

    setQuery('?demo=event');
    expect(isSyntheticDemoForced()).toBe(false);
    expect(isDemoMode()).toBe(true);
  });

  it('enables auto camera for the headless demo but not explicit synthetic mode', () => {
    setQuery('?demo=event');
    expect(usesAutoCamera()).toBe(true);

    setQuery('?headless=1');
    expect(usesAutoCamera()).toBe(true);

    setQuery('?demo=1');
    expect(usesAutoCamera()).toBe(false);

    setQuery('?demo=green');
    expect(usesAutoCamera()).toBe(false);

    setQuery('');
    expect(usesAutoCamera()).toBe(false);
  });

  it('uses the real camera in the headless demo when allowed', async () => {
    setQuery('?demo=event');
    const webcamOpen = vi.spyOn(webcamSource, 'open').mockResolvedValue(realSession);
    const demoOpen = vi.spyOn(demoSource, 'open').mockResolvedValue(demoSession);

    await expect(openCamera('demo')).resolves.toBe(realSession);
    expect(webcamOpen).toHaveBeenCalledWith(undefined, 'user');
    expect(demoOpen).not.toHaveBeenCalled();
  });

  it('falls back to the synthetic demo camera when the real camera fails', async () => {
    setQuery('?demo=event');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const webcamOpen = vi.spyOn(webcamSource, 'open').mockRejectedValue(new Error('Permission denied'));
    const demoOpen = vi.spyOn(demoSource, 'open').mockResolvedValue(demoSession);

    await expect(openCamera()).resolves.toBe(demoSession);
    expect(webcamOpen).toHaveBeenCalledTimes(1);
    expect(demoOpen).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it('uses the synthetic source when explicitly requested', async () => {
    setQuery('?demo=1');
    const webcamOpen = vi.spyOn(webcamSource, 'open').mockResolvedValue(realSession);
    const demoOpen = vi.spyOn(demoSource, 'open').mockResolvedValue(demoSession);

    await expect(openCamera()).resolves.toBe(demoSession);
    expect(demoOpen).toHaveBeenCalledTimes(1);
    expect(webcamOpen).not.toHaveBeenCalled();
  });

  it('keeps using the real camera in the normal app', async () => {
    setQuery('');
    const webcamOpen = vi.spyOn(webcamSource, 'open').mockResolvedValue(realSession);
    const demoOpen = vi.spyOn(demoSource, 'open').mockResolvedValue(demoSession);

    await expect(openCamera('cam-1')).resolves.toBe(realSession);
    expect(webcamOpen).toHaveBeenCalledWith('cam-1', 'user');
    expect(demoOpen).not.toHaveBeenCalled();
  });
});

describe('listCameras in the headless demo', () => {
  it('returns real cameras when the browser exposes them', async () => {
    setQuery('?demo=event');
    const enumerateDevices = mockEnumerateDevices([
      { kind: 'videoinput', deviceId: 'cam-1', label: 'FaceTime HD Camera' } as MediaDeviceInfo,
      { kind: 'audioinput', deviceId: 'mic-1', label: 'Microphone' } as MediaDeviceInfo,
    ]);

    const cameras = await listCameras();
    expect(enumerateDevices).toHaveBeenCalledTimes(1);
    expect(cameras).toHaveLength(1);
    expect(cameras[0]).toMatchObject({ id: 'cam-1', label: 'FaceTime HD Camera' });
  });

  it('falls back to the demo camera when no real devices exist', async () => {
    setQuery('?demo=event');
    mockEnumerateDevices([]);

    const cameras = await listCameras();
    expect(cameras).toHaveLength(1);
    expect(cameras[0]).toMatchObject({ id: 'demo', label: 'Demo camera (synthetic)' });
  });

  it('returns only the demo camera for explicit synthetic mode', async () => {
    setQuery('?demo=1');
    const enumerateDevices = mockEnumerateDevices([
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Real Camera' } as MediaDeviceInfo,
    ]);

    const cameras = await listCameras();
    expect(enumerateDevices).not.toHaveBeenCalled();
    expect(cameras[0].id).toBe('demo');
  });
});
