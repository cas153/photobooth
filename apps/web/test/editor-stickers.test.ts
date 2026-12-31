// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig } from '@boothstack/shared';
import { EditorScreen } from '../src/components/EditorScreen';
import { api } from '../src/lib/api';

vi.mock('react-konva', async () => {
  const React = await import('react');
  const forwardRef = React.forwardRef;

  const Stage = forwardRef((props: { children?: ReactNode }, ref) => {
    React.useImperativeHandle(ref, () => ({
      findOne: (selector: string) => ({ name: selector.slice(1) }),
    }));
    return React.createElement('div', { 'data-konva': 'Stage' }, props.children);
  });

  const Layer = (props: { children?: ReactNode }) =>
    React.createElement('div', { 'data-konva': 'Layer' }, props.children);

  const Image = (props: { listening?: boolean; width?: number; height?: number }) =>
    React.createElement('div', {
      'data-konva': 'Image',
      'data-listening': String(props.listening ?? true),
      'data-width': String(props.width ?? ''),
      'data-height': String(props.height ?? ''),
    });

  const Group = (props: {
    name?: string;
    onClick?: () => void;
    children?: ReactNode;
  }) =>
    React.createElement(
      'div',
      {
        'data-konva': 'Group',
        'data-name': props.name ?? '',
        onClick: props.onClick,
      },
      props.children,
    );

  const Rect = (props: { fill?: string; width?: number; height?: number }) =>
    React.createElement('div', {
      'data-konva': 'Rect',
      'data-fill': String(props.fill ?? ''),
      'data-width': String(props.width ?? ''),
      'data-height': String(props.height ?? ''),
    });

  const Circle = () => React.createElement('div', { 'data-konva': 'Circle' });
  const Text = () => React.createElement('div', { 'data-konva': 'Text' });

  const Transformer = forwardRef((props: { children?: ReactNode }, ref) => {
    React.useImperativeHandle(ref, () => ({
      nodes: (nodes: Array<{ name?: string }>) => {
        (globalThis as { __transformerNodes?: Array<{ name?: string }> }).__transformerNodes = nodes;
      },
      getLayer: () => ({ batchDraw: () => {} }),
    }));
    return React.createElement('div', { 'data-konva': 'Transformer' }, props.children);
  });

  return { Stage, Layer, Image, Group, Circle, Rect, Text, Transformer };
});

vi.mock('../src/lib/process', () => ({
  composePhoto: vi.fn(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 100;
    return canvas;
  }),
  computeMask: vi.fn(async () => null),
  loadImage: vi.fn(async (url: string) => ({
    src: url,
    naturalWidth: 100,
    naturalHeight: 100,
    width: 100,
    height: 100,
  })),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe() {}
  disconnect() {}
  unobserve() {}
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver =
    ResizeObserverStub as unknown as typeof ResizeObserver;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  delete (globalThis as { __transformerNodes?: unknown }).__transformerNodes;
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function makeBooth() {
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = 100;
  rawCanvas.height = 100;
  const processedCanvas = document.createElement('canvas');
  processedCanvas.width = 100;
  processedCanvas.height = 100;
  return {
    sessionId: 's1',
    guestStage: 'editor',
    rawCanvas,
    processedCanvas,
    template: null,
    backdropId: 'none',
    cutoutMode: 'none',
    cameraEffect: 'none',
  } as never;
}

describe('EditorScreen sticker hit areas', () => {
  it('makes the photo non-listening and gives each sticker a full transparent hit rect', async () => {
    vi.spyOn(api, 'getStickerPacks').mockResolvedValue([
      {
        id: 'birthday',
        name: 'Birthday',
        stickers: [{ id: 'birthday/balloons', name: 'Balloons', url: '/stickers/birthday/balloons.png' }],
      },
    ]);
    vi.spyOn(api, 'getBackdrops').mockResolvedValue([]);

    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(
        createElement(EditorScreen, {
          config,
          booth: makeBooth(),
          patchBooth: () => {},
          onRetake: () => {},
          onDone: () => {},
        }),
      );
    });
    await flush();

    const thumb = container.querySelector('.sticker-thumb') as HTMLButtonElement | null;
    expect(thumb).not.toBeNull();
    await act(async () => {
      thumb!.click();
    });
    await flush();

    // The captured photo must not intercept pointer events; empty clicks fall
    // through to the Stage so they can deselect.
    const images = Array.from(container.querySelectorAll('[data-konva="Image"]'));
    expect(images.length).toBeGreaterThanOrEqual(2);
    expect(images[0].getAttribute('data-listening')).toBe('false');
    expect(images[1].getAttribute('data-listening')).toBe('true');

    // The sticker Group has a transparent Rect covering its bounding box so
    // clicks on transparent PNG pixels still select/drag the sticker.
    const groups = Array.from(container.querySelectorAll('[data-konva="Group"]'));
    const stickerGroup = groups.find((g) => g.getAttribute('data-name')?.startsWith('st_'));
    expect(stickerGroup).not.toBeNull();

    const rect = stickerGroup!.querySelector('[data-konva="Rect"]');
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute('data-fill')).toBe('transparent');
    expect(rect!.getAttribute('data-width')).toBe('22');
    expect(rect!.getAttribute('data-height')).toBe('22');

    // The Transformer is attached to the sticker Group, not the photo.
    expect(container.querySelector('[data-konva="Transformer"]')).not.toBeNull();
    const nodes = (globalThis as { __transformerNodes?: Array<{ name?: string }> }).__transformerNodes;
    expect(nodes).toHaveLength(1);
    expect(nodes![0].name).toBe(stickerGroup!.getAttribute('data-name'));
  });
});
