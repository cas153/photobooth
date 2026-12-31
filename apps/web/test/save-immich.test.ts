// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig, type StoredPhoto } from '@boothstack/shared';
import type { BoothState } from '../src/App';
import { SaveScreen } from '../src/components/SaveScreen';
import { api } from '../src/lib/api';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const photo: StoredPhoto = {
  id: 'p_test',
  sessionId: 's',
  seq: 0,
  file: '/photos/p_test.jpg',
  mime: 'image/jpeg',
  capturedAt: '2026-12-29T00:00:00.000Z',
  camera: {
    id: '',
    kind: 'uvc',
    label: 'Test',
    capabilities: { preview: true, stills: true },
  },
  bytes: 123,
};

const fakeCanvas = {
  toDataURL: () => 'data:image/jpeg;base64,AAAA',
  toBlob: (cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/jpeg' })),
} as unknown as HTMLCanvasElement;

function makeBooth(): BoothState {
  return {
    guestStage: 'save',
    sessionId: 's',
    seq: 0,
    rawCanvas: null,
    processedCanvas: fakeCanvas,
    photo,
    backdropId: 'none',
    cutoutMode: 'none',
    cameraEffect: 'none',
    cameraLabel: 'Test',
    cameraId: '',
    template: null,
    rawPhotos: [],
  };
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function renderSaveScreen(onRestart: () => void) {
  act(() => {
    root.render(
      createElement(SaveScreen, {
        config: toPublicConfig(defaultConfig()),
        booth: makeBooth(),
        patchBooth: () => {},
        onRestart,
        onRetake: () => {},
      }),
    );
  });
}

describe('SaveScreen Next Guest Immich upload', () => {
  it('triggers an Immich upload for the finalized photo and restarts', async () => {
    const upload = vi
      .spyOn(api, 'uploadPhotoToImmich')
      .mockResolvedValue({ uploaded: true, duplicate: false, skipped: false, albumAdded: true });
    const onRestart = vi.fn();
    renderSaveScreen(onRestart);

    const next = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Next Guest'),
    ) as HTMLButtonElement | undefined;
    expect(next).toBeTruthy();

    await act(async () => {
      next!.click();
      await Promise.resolve();
    });

    expect(upload).toHaveBeenCalledWith('p_test');
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('still restarts when Immich is unavailable or the upload fails', async () => {
    vi.spyOn(api, 'uploadPhotoToImmich').mockRejectedValue(new Error('immich offline'));
    const onRestart = vi.fn();
    renderSaveScreen(onRestart);

    const next = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Next Guest'),
    ) as HTMLButtonElement | undefined;
    expect(next).toBeTruthy();

    await act(async () => {
      next!.click();
      await Promise.resolve();
    });

    expect(onRestart).toHaveBeenCalledTimes(1);
  });
});

describe('SaveScreen email delivery', () => {
  function setEmail(value: string) {
    const input = container.querySelector('input[type="email"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return input;
  }

  function emailButton() {
    return Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Email it',
    ) as HTMLButtonElement;
  }

  it('queues a photo email for delivery and clears the address', async () => {
    const emailSpy = vi
      .spyOn(api, 'emailPhoto')
      .mockResolvedValue({ queued: true, delivered: false, status: 'queued', reason: 'smtp not configured' });
    renderSaveScreen(() => {});
    const input = setEmail('guest@example.com');

    await act(async () => {
      emailButton().click();
      await Promise.resolve();
    });

    expect(emailSpy).toHaveBeenCalledWith('p_test', 'guest@example.com');
    expect(container.querySelector('.save-status')!.textContent).toContain('Saved to the send queue');
    expect(input.value).toBe('');
  });

  it('rejects an invalid email address without calling the server', async () => {
    const emailSpy = vi.spyOn(api, 'emailPhoto');
    renderSaveScreen(() => {});
    setEmail('not-an-email');

    await act(async () => {
      emailButton().click();
      await Promise.resolve();
    });

    expect(emailSpy).not.toHaveBeenCalled();
    expect(container.querySelector('.save-status')!.textContent).toContain('valid email address');
  });
});
