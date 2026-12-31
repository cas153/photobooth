// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PhotoTemplate } from '@boothstack/shared';
import { PhotoTemplatePreview } from '../src/components/PhotoTemplatePreview';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function makeTemplate(photoCount: number): PhotoTemplate {
  const photos = Array.from({ length: photoCount }, (_, i) => ({
    x1: 120,
    y1: 180 + i * 100,
    x2: 540,
    y2: 720 + i * 100,
    fit: 'cover' as const,
  }));
  return {
    id: 'test',
    name: 'Test Template',
    packId: 'wedding',
    backdrop: {
      id: 'bg',
      file: 'backdrops/bg.svg',
      url: '/themes/wedding/backdrops/bg.svg',
      width: 1200,
      height: 1800,
    },
    photos,
    foregrounds: [
      {
        id: 'frame',
        file: 'frames/frame.svg',
        url: '/themes/wedding/frames/frame.svg',
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 1800,
      },
    ],
  };
}

describe('PhotoTemplatePreview', () => {
  it('renders the Backdrop, foreground frames, and numbered photo boxes', async () => {
    const template = makeTemplate(3);
    await act(async () => {
      root.render(createElement(PhotoTemplatePreview, { template }));
    });

    const preview = container.querySelector('.photo-template-preview') as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview!.getAttribute('aria-label')).toContain('3 photos');

    const bg = container.querySelector('.photo-template-preview-backdrop') as HTMLImageElement | null;
    expect(bg).not.toBeNull();
    expect(bg!.getAttribute('src')).toBe('/themes/wedding/backdrops/bg.svg');

    const photos = container.querySelectorAll('.photo-template-preview-photo');
    expect(photos).toHaveLength(3);
    const numbers = Array.from(container.querySelectorAll('.photo-template-preview-number')).map(
      (n) => n.textContent,
    );
    expect(numbers).toEqual(['1', '2', '3']);

    const first = photos[0] as HTMLElement;
    expect(first.style.left).toBe('10%');
    expect(first.style.top).toBe('10%');
    expect(first.style.width).toBe('35%');
    expect(first.style.height).toBe('30%');

    const frames = container.querySelectorAll('.photo-template-preview-frame');
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLImageElement;
    expect(frame.getAttribute('src')).toBe('/themes/wedding/frames/frame.svg');
    expect(frame.style.left).toBe('0%');
    expect(frame.style.top).toBe('0%');
    expect(frame.style.width).toBe('100%');
    expect(frame.style.height).toBe('100%');
  });

  it('supports 1–5 photo slots', async () => {
    for (const count of [1, 5]) {
      const template = makeTemplate(count);
      await act(async () => {
        root.render(createElement(PhotoTemplatePreview, { template }));
      });
      expect(container.querySelectorAll('.photo-template-preview-photo')).toHaveLength(count);
      expect(container.querySelectorAll('.photo-template-preview-number')).toHaveLength(count);
    }
  });
});
