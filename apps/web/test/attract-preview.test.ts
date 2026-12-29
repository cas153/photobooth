// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig } from '@photobooth/shared';
import { AttractPreview } from '../src/components/AttractPreview';
import { ActiveBackgroundPreview } from '../src/components/ActiveBackgroundPreview';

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

describe('AttractPreview', () => {
  it('renders the title, tap hint, and gradient menu background', async () => {
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AttractPreview, { config }));
    });

    const preview = container.querySelector('.attract-preview') as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview!.textContent).toContain('Photobooth');
    expect(preview!.textContent).toContain('Tap anywhere to start');
    expect(preview!.getAttribute('style')).toContain('linear-gradient');
    expect(preview!.getAttribute('aria-label')).toContain('Attract screen preview');
  });

  it('renders an image menu background as a background-image', async () => {
    const config = toPublicConfig(defaultConfig());
    config.theme.menuBackground = '/backgrounds/party.svg';
    config.title = 'Party Booth';

    await act(async () => {
      root.render(createElement(AttractPreview, { config }));
    });

    const preview = container.querySelector('.attract-preview') as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview!.textContent).toContain('Party Booth');
    expect(preview!.getAttribute('style')).toContain('/backgrounds/party.svg');
  });
});

describe('ActiveBackgroundPreview', () => {
  const backgrounds = [
    { id: 'bg1', name: 'Party Confetti', url: '/backgrounds/party.svg' },
    { id: 'bg2', name: 'Beach', url: '/backgrounds/beach.svg' },
  ];

  it('renders the selected background image and name', async () => {
    await act(async () => {
      root.render(
        createElement(ActiveBackgroundPreview, { backgroundId: 'bg1', backgrounds }),
      );
    });

    const preview = container.querySelector('.bg-preview') as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview!.getAttribute('style')).toContain('/backgrounds/party.svg');
    expect(preview!.textContent).toContain('Party Confetti');
    expect(preview!.getAttribute('aria-label')).toBe('Active background: Party Confetti');
  });

  it('shows a placeholder when the active background is none', async () => {
    await act(async () => {
      root.render(
        createElement(ActiveBackgroundPreview, { backgroundId: 'none', backgrounds }),
      );
    });

    expect(container.querySelector('.bg-preview-empty')).not.toBeNull();
    expect(container.textContent).toContain('None (original camera view)');
  });

  it('shows a placeholder when the selected background is missing from the catalog', async () => {
    await act(async () => {
      root.render(
        createElement(ActiveBackgroundPreview, { backgroundId: 'missing', backgrounds }),
      );
    });

    expect(container.querySelector('.bg-preview-empty')).not.toBeNull();
  });
});
