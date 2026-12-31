// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig } from '@boothstack/shared';
import { StageEditor } from '../src/components/StageEditor';
import { openCamera } from '../src/lib/camera';

vi.mock('../src/lib/camera', () => ({
  openCamera: vi.fn(),
}));

vi.mock('../src/lib/process', () => ({
  computeMask: async () => null,
  composePhoto: (source: HTMLCanvasElement) => source,
  loadImageCached: async () => null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalPlay = HTMLMediaElement.prototype.play;

let stubContext: Record<string, unknown>;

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

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function makeStubContext() {
  return {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
}

beforeEach(() => {
  stubContext = makeStubContext();
  (HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () =>
    stubContext;
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined) as unknown as typeof HTMLMediaElement.prototype.play;
  vi.mocked(openCamera).mockResolvedValue(fakeSession);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = originalGetContext;
  HTMLMediaElement.prototype.play = originalPlay;
  vi.restoreAllMocks();
});

function renderEditor() {
  const cfg = defaultConfig();
  return act(async () => {
    root.render(
      createElement(StageEditor, {
        behavior: cfg.behavior,
        camera: cfg.camera,
        backdrops: [],
        onCommit: () => {},
      }),
    );
    await flush();
  });
}

describe('StageEditor paused preview', () => {
  it('starts paused with a slashed-through eye icon and does not open the camera', async () => {
    await renderEditor();

    expect(openCamera).not.toHaveBeenCalled();
    const overlay = container.querySelector('.stage-preview-paused') as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay!.querySelector('svg')).not.toBeNull();
    expect(overlay!.querySelector('line')).not.toBeNull();
    expect(overlay!.textContent).toContain('Camera preview paused');
    expect(overlay!.textContent).toContain('Click to open the camera');
    expect(container.textContent).not.toContain('Live camera');
  });

  it('opens the camera when the preview is clicked', async () => {
    await renderEditor();

    const overlay = container.querySelector('.stage-preview-paused') as HTMLElement | null;
    expect(overlay).not.toBeNull();

    await act(async () => {
      overlay!.click();
      await flush();
    });
    await act(async () => {
      await flush();
    });

    expect(openCamera).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.stage-preview-paused')).toBeNull();
    expect(container.textContent).toContain('Live camera');
    expect(container.textContent).toContain('Test Camera');
  });

  it('falls back to the sample and retries when the camera fails', async () => {
    vi.mocked(openCamera).mockRejectedValueOnce(new Error('No camera'));
    await renderEditor();

    const overlay = container.querySelector('.stage-preview-paused') as HTMLElement | null;
    expect(overlay).not.toBeNull();

    await act(async () => {
      overlay!.click();
      await flush();
    });
    await act(async () => {
      await flush();
    });

    expect(openCamera).toHaveBeenCalledTimes(1);
    const errorBox = container.querySelector('.stage-cam-error') as HTMLElement | null;
    expect(errorBox).not.toBeNull();
    expect(errorBox!.textContent).toContain('No camera');
    expect(container.textContent).toContain('Sample subject on a chroma Backdrop');

    const retry = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Retry camera',
    ) as HTMLButtonElement | null;
    expect(retry).not.toBeNull();

    vi.mocked(openCamera).mockResolvedValue(fakeSession);
    await act(async () => {
      retry!.click();
      await flush();
    });
    await act(async () => {
      await flush();
    });

    expect(openCamera).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Live camera');
  });
});
