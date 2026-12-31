// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig, type PhotoTemplate, type ThemePack } from '@boothstack/shared';
import { TemplateScreen } from '../src/components/TemplateScreen';
import { api } from '../src/lib/api';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function collage(id: string, name: string, photoCount: number): PhotoTemplate {
  return {
    id,
    name,
    description: `${name} description`,
    packId: 'wedding',
    backdrop: {
      id: 'wedding-bg',
      file: 'backdrops/wedding-bg.svg',
      url: '/themes/wedding/backdrops/wedding-bg.svg',
      width: 1200,
      height: 1800,
    },
    photos: Array.from({ length: photoCount }, (_, i) => ({
      x1: 100,
      y1: i * 200,
      x2: 500,
      y2: i * 200 + 150,
      fit: 'cover' as const,
    })),
    foregrounds: [
      {
        id: `${id}-frame`,
        file: 'frames/wedding-frame.svg',
        url: '/themes/wedding/frames/wedding-frame.svg',
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 1800,
      },
    ],
  };
}

function weddingTheme(): ThemePack {
  return {
    id: 'wedding',
    name: 'Wedding',
    description: 'Soft florals',
    version: '1.0.0',
    backdrops: [],
    frames: [],
    photoTemplates: [
      collage('wedding-classic-3', 'Wedding Classic 3-Photo', 3),
      collage('wedding-portrait-1', 'Wedding Portrait', 1),
    ],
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

describe('TemplateScreen', () => {
  it('shows active templates and selects one', async () => {
    vi.spyOn(api, 'getThemes').mockResolvedValue([weddingTheme()]);
    const config = toPublicConfig(defaultConfig());
    const onSelect = vi.fn();
    const onFallback = vi.fn();

    await act(async () => {
      root.render(
        createElement(TemplateScreen, {
          config,
          onSelect,
          onBack: () => {},
          onFallback,
        }),
      );
    });
    await flush();

    const cards = container.querySelectorAll('.template-card');
    expect(cards).toHaveLength(2);
    expect(container.textContent).toContain('Wedding Classic 3-Photo');
    expect(container.textContent).toContain('Wedding Portrait');

    expect(container.querySelectorAll('.template-card .photo-template-preview')).toHaveLength(2);
    const firstCard = cards[0] as HTMLElement;
    expect(firstCard.querySelectorAll('.photo-template-preview-photo')).toHaveLength(3);
    expect(
      Array.from(firstCard.querySelectorAll('.photo-template-preview-number')).map((n) => n.textContent),
    ).toEqual(['1', '2', '3']);
    expect(firstCard.querySelectorAll('.photo-template-preview-frame')).toHaveLength(1);

    await act(async () => {
      (cards[0] as HTMLButtonElement).click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].id).toBe('wedding-classic-3');
    expect(onFallback).not.toHaveBeenCalled();
  });

  it('falls back to the legacy flow when no active templates exist', async () => {
    vi.spyOn(api, 'getThemes').mockResolvedValue([]);
    const config = toPublicConfig(defaultConfig());
    config.photoTemplates.activeTemplateIds = [];
    config.photoTemplates.activeThemePackId = '';
    const onFallback = vi.fn();

    await act(async () => {
      root.render(
        createElement(TemplateScreen, {
          config,
          onSelect: () => {},
          onBack: () => {},
          onFallback,
        }),
      );
    });
    await flush();

    expect(onFallback).toHaveBeenCalledTimes(1);
  });
});
