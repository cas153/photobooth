// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  defaultConfig,
  toPublicConfig,
  type BackgroundItem,
  type PhotoTemplate,
  type PublicConfig,
  type StickerPack,
  type ThemePack,
} from '@boothstack/shared';
import { AdminScreen } from '../src/components/AdminScreen';
import { api } from '../src/lib/api';

vi.mock('../src/lib/camera', () => ({
  listCameras: async () => [],
}));

vi.mock('../src/components/StageEditor', () => ({
  StageEditor: () => null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function clickButton(text: string) {
  const btn = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement | null;
  expect(btn).not.toBeNull();
  await act(async () => {
    btn!.click();
    await flush();
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.setItem('photobooth.admin', '0000');
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  sessionStorage.removeItem('photobooth.admin');
  vi.restoreAllMocks();
});

function mockAdminData(
  serverHostname = '',
  themes: ThemePack[] = [],
  backdrops: BackgroundItem[] = [],
  stickerPacks: StickerPack[] = [],
) {
  vi.spyOn(api, 'adminVerify').mockResolvedValue(true);
  vi.spyOn(api, 'adminListEvents').mockResolvedValue([
    { id: 'evt1', name: 'Event One', createdAt: '2026-01-01', code: 'abc123', photoCount: 2, active: true },
    { id: 'evt2', name: 'Event Two', createdAt: '2026-01-02', code: 'def456', photoCount: 0, active: false },
  ]);
  vi.spyOn(api, 'getBackdrops').mockResolvedValue(backdrops);
  vi.spyOn(api, 'adminListPhotos').mockResolvedValue([]);
  vi.spyOn(api, 'adminEmailQueue').mockResolvedValue([]);
  vi.spyOn(api, 'adminImmichStatus').mockResolvedValue({ ok: false, configured: false, albumId: '' });
  vi.spyOn(api, 'adminServerHostname').mockResolvedValue({ hostname: serverHostname });
  vi.spyOn(api, 'getThemes').mockResolvedValue(themes);
  vi.spyOn(api, 'getStickerPacks').mockResolvedValue(stickerPacks);
}

describe('AdminScreen layout', () => {
  it('renders tabbed admin rows and event selector', async () => {
    mockAdminData();
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AdminScreen, { config, onConfigChanged: () => {}, onExit: () => {} }));
      await flush();
    });

    expect(container.textContent).toContain('Choose event');
    expect(container.textContent).toContain('Edit Event');
    expect(container.textContent).toContain('Global settings');
    expect(container.textContent).toContain('Attract Screen');
    expect(container.textContent).toContain('Guest Features');
    expect(container.textContent).toContain('Photo Templates');
    expect(container.textContent).toContain('View Photos');
    expect(container.textContent).toContain('Export Settings');
    expect(container.textContent).toContain('Camera');
    expect(container.textContent).toContain('Server');
    expect(container.textContent).toContain('Admin access');

    // Attract Screen is the default Edit Event tab.
    expect(container.textContent).toContain('Event Layout');

    await clickButton('View Photos');
    expect(container.textContent).toContain('Photo Library');

    await clickButton('Export Settings');
    expect(container.textContent).toContain('Integrations');

    await clickButton('Guest Features');
    expect(container.textContent).toContain('Guest options');
    expect(container.textContent).not.toContain('Photo templates');

    await clickButton('Photo Templates');
    expect(container.textContent).toContain('Photo templates');
    expect(container.textContent).toContain('Sticker Packs');

    await clickButton('Server');
    expect(container.querySelector('#a-server-hostname')).not.toBeNull();

    await clickButton('Admin access');
    expect(container.querySelector('#a-newcode')).not.toBeNull();

    await clickButton('Camera');
    expect(container.querySelector('#a-cam')).not.toBeNull();

    const eventSelect = container.querySelector('#a-event') as HTMLSelectElement | null;
    expect(eventSelect).not.toBeNull();
    expect(eventSelect!.options.length).toBe(2);
    expect(eventSelect!.value).toBe('evt1');

    const manageBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Manage');
    expect(manageBtn).toBeTruthy();
    await act(async () => {
      manageBtn!.click();
    });
    expect(container.textContent).toContain('Manage events');
    expect(container.querySelectorAll('.event-row').length).toBe(2);
  });

  it('switches the visitor\'s active Event from the event selector', async () => {
    mockAdminData();
    const nextConfig = toPublicConfig(defaultConfig());
    const activateSpy = vi.spyOn(api, 'adminActivateEvent').mockResolvedValue({ ok: true, config: nextConfig });
    const changed = vi.fn();
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AdminScreen, { config, onConfigChanged: changed, onExit: () => {} }));
      await flush();
    });

    const select = container.querySelector('#a-event') as HTMLSelectElement;
    await act(async () => {
      select.value = 'evt2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await flush();
    });

    expect(activateSpy).toHaveBeenCalledWith('0000', 'evt2');
    expect(changed).toHaveBeenCalledWith(nextConfig);
  });

  it('saves the server hostname on blur', async () => {
    mockAdminData('old.example.com');
    const setSpy = vi.spyOn(api, 'adminSetServerHostname').mockResolvedValue({ hostname: 'new.example.com' });
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AdminScreen, { config, onConfigChanged: () => {}, onExit: () => {} }));
      await flush();
    });
    await clickButton('Server');

    const input = container.querySelector('#a-server-hostname') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.value).toBe('old.example.com');

    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input!, 'new.example.com');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
    });
    expect(input!.value).toBe('new.example.com');

    await act(async () => {
      input!.dispatchEvent(new Event('focusout', { bubbles: true }));
      await flush();
    });
    expect(setSpy).toHaveBeenCalledWith('0000', 'new.example.com');
  });

  it('shows theme pack Photo templates and toggles active templates', async () => {
    const template: PhotoTemplate = {
      id: 'wedding-classic-3',
      name: 'Wedding Classic 3-Photo',
      description: 'Three portraits',
      packId: 'wedding',
      backdrop: {
        id: 'wedding-bg',
        file: 'backdrops/wedding-bg.svg',
        url: '/themes/wedding/backdrops/wedding-bg.svg',
        width: 1200,
        height: 1800,
      },
      photos: [
        { x1: 0, y1: 0, x2: 600, y2: 900 },
        { x1: 600, y1: 0, x2: 1200, y2: 900 },
        { x1: 0, y1: 900, x2: 1200, y2: 1800 },
      ],
      foregrounds: [
        {
          id: 'wedding-frame',
          file: 'frames/wedding-frame.svg',
          url: '/themes/wedding/frames/wedding-frame.svg',
          x1: 0,
          y1: 0,
          x2: 1200,
          y2: 1800,
        },
      ],
    };
    const theme: ThemePack = {
      id: 'wedding',
      name: 'Wedding',
      description: 'Soft florals',
      version: '1.0.0',
      backdrops: [],
      frames: [],
      photoTemplates: [template],
    };
    mockAdminData('', [theme]);
    const updateSpy = vi
      .spyOn(api, 'adminUpdateConfig')
      .mockResolvedValue(toPublicConfig(defaultConfig()));

    await act(async () => {
      root.render(
        createElement(AdminScreen, {
          config: toPublicConfig(defaultConfig()),
          onConfigChanged: () => {},
          onExit: () => {},
        }),
      );
      await flush();
    });
    await clickButton('Photo Templates');

    expect(container.textContent).toContain('Photo templates');
    expect(container.textContent).toContain('Wedding Classic 3-Photo');

    const row = container.querySelector('.photo-template-row') as HTMLElement | null;
    expect(row).not.toBeNull();
    expect(row!.querySelectorAll('.photo-template-preview-photo')).toHaveLength(3);
    expect(row!.querySelectorAll('.photo-template-preview-frame')).toHaveLength(1);
    expect(
      Array.from(row!.querySelectorAll('.photo-template-preview-number')).map((n) => n.textContent),
    ).toEqual(['1', '2', '3']);

    const toggle = container.querySelector('.photo-template-pack .toggle') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    await act(async () => {
      toggle!.click();
      await flush();
    });
    expect(updateSpy).toHaveBeenCalled();
  });

  it('previews the attract screen and active Backdrop, updating live', async () => {
    const backdrops: BackgroundItem[] = [
      { id: 'bg1', name: 'Party Confetti', url: '/backgrounds/party.svg' },
      { id: 'bg2', name: 'Beach', url: '/backgrounds/beach.svg' },
    ];
    mockAdminData('', [], backdrops);
    const config: PublicConfig = {
      ...toPublicConfig(defaultConfig()),
      title: 'My Event',
    };
    config.theme = { ...config.theme, menuBackground: '/backgrounds/menu.svg' };
    config.behavior = { ...config.behavior, defaultBackdropId: 'bg1' };

    const updateSpy = vi
      .spyOn(api, 'adminUpdateConfig')
      .mockImplementation(async (_code, patch) => {
        return { ...config, ...(patch as Partial<PublicConfig>) } as PublicConfig;
      });

    await act(async () => {
      root.render(
        createElement(AdminScreen, {
          config,
          onConfigChanged: () => {},
          onExit: () => {},
        }),
      );
      await flush();
    });

    const attract = container.querySelector('.attract-preview') as HTMLElement | null;
    expect(attract).not.toBeNull();
    expect(attract!.textContent).toContain('My Event');
    expect(attract!.getAttribute('style')).toContain('/backgrounds/menu.svg');

    const bg = container.querySelector('.backdrop-preview') as HTMLElement | null;
    expect(bg).not.toBeNull();
    expect(bg!.getAttribute('style')).toContain('/backgrounds/party.svg');
    expect(bg!.textContent).toContain('Party Confetti');

    await clickButton('Guest Features');
    const select = container.querySelector('#a-bgdefault') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(select!, 'bg2');
      select!.dispatchEvent(new Event('change', { bubbles: true }));
      await flush();
    });

    expect(updateSpy).toHaveBeenCalled();
    await clickButton('Attract Screen');
    const bgAfter = container.querySelector('.backdrop-preview') as HTMLElement | null;
    expect(bgAfter!.getAttribute('style')).toContain('/backgrounds/beach.svg');
    expect(bgAfter!.textContent).toContain('Beach');
  });

  it('toggles auto-snap and overrides the snapshot countdown', async () => {
    mockAdminData();
    const updateSpy = vi
      .spyOn(api, 'adminUpdateConfig')
      .mockResolvedValue(toPublicConfig(defaultConfig()));

    await act(async () => {
      root.render(
        createElement(AdminScreen, {
          config: toPublicConfig(defaultConfig()),
          onConfigChanged: () => {},
          onExit: () => {},
        }),
      );
      await flush();
    });
    await clickButton('Guest Features');

    const autoSnapRow = Array.from(container.querySelectorAll('.admin-toggle-row')).find((row) =>
      row.textContent?.includes('Auto-snap photos'),
    ) as HTMLElement | null;
    expect(autoSnapRow).not.toBeNull();
    const toggle = autoSnapRow!.querySelector('.toggle') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    await act(async () => {
      toggle!.click();
      await flush();
    });
    expect(updateSpy).toHaveBeenCalled();
    const firstPatch = updateSpy.mock.calls[0][1] as { behavior?: { autoSnap?: boolean } };
    expect(firstPatch.behavior?.autoSnap).toBe(true);

    const countdown = container.querySelector('#a-countdown') as HTMLInputElement | null;
    expect(countdown).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(countdown!, '5');
      countdown!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
    });
    expect(updateSpy).toHaveBeenCalledTimes(2);
    const secondPatch = updateSpy.mock.calls[1][1] as { behavior?: { countdownSeconds?: number } };
    expect(secondPatch.behavior?.countdownSeconds).toBe(5);
  });

  it('shows sticker packs under Photo Templates and toggles active packs', async () => {
    const packs: StickerPack[] = [
      {
        id: 'wedding',
        name: 'Wedding',
        stickers: [{ id: 'wedding/heart', name: 'Heart', url: '/stickers/wedding/heart.png' }],
      },
      {
        id: 'party',
        name: 'Party',
        stickers: [{ id: 'party/star', name: 'Star', url: '/stickers/party/star.png' }],
      },
    ];
    mockAdminData('', [], [], packs);
    const updateSpy = vi
      .spyOn(api, 'adminUpdateConfig')
      .mockImplementation(async (_code, patch) => ({
        ...toPublicConfig(defaultConfig()),
        ...(patch as Partial<PublicConfig>),
      }));

    await act(async () => {
      root.render(
        createElement(AdminScreen, {
          config: toPublicConfig(defaultConfig()),
          onConfigChanged: () => {},
          onExit: () => {},
        }),
      );
      await flush();
    });
    await clickButton('Photo Templates');

    const rows = Array.from(container.querySelectorAll('.admin-toggle-row')).filter((row) =>
      row.textContent?.includes('Wedding') || row.textContent?.includes('Party'),
    ) as HTMLElement[];
    expect(rows.length).toBe(2);

    const weddingRow = rows.find((row) => row.textContent?.includes('Wedding')) as HTMLElement;
    const partyRow = rows.find((row) => row.textContent?.includes('Party')) as HTMLElement;
    expect(weddingRow.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('true');
    expect(partyRow.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('true');

    // Disable Wedding: explicit active list contains only Party.
    await act(async () => {
      (weddingRow.querySelector('.toggle') as HTMLButtonElement).click();
      await flush();
    });
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy.mock.calls[0][1]).toEqual({ stickerPacks: { activePackIds: ['party'] } });
    expect(partyRow.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('true');
    expect(weddingRow.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('false');

    // Disable Party too: explicit empty list disables all packs.
    await act(async () => {
      (partyRow.querySelector('.toggle') as HTMLButtonElement).click();
      await flush();
    });
    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(updateSpy.mock.calls[1][1]).toEqual({ stickerPacks: { activePackIds: [] } });
    expect(partyRow.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('false');

    // Re-enable Party.
    await act(async () => {
      (partyRow.querySelector('.toggle') as HTMLButtonElement).click();
      await flush();
    });
    expect(updateSpy).toHaveBeenCalledTimes(3);
    expect(updateSpy.mock.calls[2][1]).toEqual({ stickerPacks: { activePackIds: ['party'] } });
  });

  it('labels theme colors as Button, Text, and Highlight and updates the attract preview live', async () => {
    mockAdminData();
    const config = toPublicConfig(defaultConfig());
    const updateSpy = vi
      .spyOn(api, 'adminUpdateConfig')
      .mockImplementation(async (_code, patch) => ({
        ...config,
        ...(patch as Partial<PublicConfig>),
      }) as PublicConfig);

    await act(async () => {
      root.render(
        createElement(AdminScreen, {
          config,
          onConfigChanged: () => {},
          onExit: () => {},
        }),
      );
      await flush();
    });

    expect(container.querySelector('label[for="a-primary"]')?.textContent).toBe('Button Color');
    expect(container.querySelector('label[for="a-text"]')?.textContent).toBe('Text Color');
    expect(container.querySelector('label[for="a-accent"]')?.textContent).toBe('Highlight Color');

    const preview = container.querySelector('.attract-preview') as HTMLElement;
    const tap = preview.querySelector('.tap-hint') as HTMLElement;

    const setColor = async (id: string, value: string) => {
      const input = container.querySelector(`#${id}`) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
      await act(async () => {
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await Promise.resolve();
      });
    };

    await setColor('a-primary', '#123456');
    await setColor('a-text', '#abcdef');
    await setColor('a-accent', '#654321');

    expect(preview.style.color).toBe('rgb(171, 205, 239)');
    expect(tap.style.backgroundColor).toBe('rgb(18, 52, 86)');
    expect(tap.style.borderColor).toBe('rgb(101, 67, 33)');
    expect(tap.style.color).toBe('rgb(171, 205, 239)');

    const textInput = container.querySelector('#a-text') as HTMLInputElement;
    await act(async () => {
      textInput.dispatchEvent(new Event('focusout', { bubbles: true }));
      await flush();
    });
    expect(updateSpy).toHaveBeenCalled();
    const patch = updateSpy.mock.calls[0][1] as {
      theme?: { text?: string; primary?: string; accent?: string };
    };
    expect(patch.theme?.text).toBe('#abcdef');
    expect(patch.theme?.primary).toBe('#123456');
    expect(patch.theme?.accent).toBe('#654321');
  });

  it('renders a read-only demo admin without login and disables writes', async () => {
    const original = api.capabilities.adminWrites;
    api.capabilities.adminWrites = false;
    try {
      mockAdminData();
      const config = toPublicConfig(defaultConfig());
      await act(async () => {
        root.render(
          createElement(AdminScreen, {
            config,
            onConfigChanged: () => {},
            onExit: () => {},
          }),
        );
        await flush();
      });

      expect(container.textContent).toContain('Read-only demo');
      expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Unlock')).toBe(false);

      const fieldsets = Array.from(container.querySelectorAll('fieldset.admin-readonly-fieldset')) as HTMLFieldSetElement[];
      expect(fieldsets.length).toBe(2);
      expect(fieldsets.every((f) => f.disabled)).toBe(true);

      const titleInput = container.querySelector('#a-title') as HTMLInputElement | null;
      expect(titleInput).not.toBeNull();
      expect(titleInput!.closest('fieldset')?.disabled).toBe(true);

      const eventSelect = container.querySelector('#a-event') as HTMLSelectElement;
      expect(eventSelect.disabled).toBe(true);
      const manage = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Manage') as HTMLButtonElement;
      expect(manage.disabled).toBe(true);

      // Section tabs remain clickable so the read-only content can be inspected.
      await clickButton('Camera');
      const cameraSelect = container.querySelector('#a-cam') as HTMLSelectElement | null;
      expect(cameraSelect).not.toBeNull();
      expect(cameraSelect!.closest('fieldset')?.disabled).toBe(true);
    } finally {
      api.capabilities.adminWrites = original;
    }
  });
});
