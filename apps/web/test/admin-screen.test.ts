// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig } from '@photobooth/shared';
import { AdminScreen } from '../src/components/AdminScreen';
import { api } from '../src/lib/api';

vi.mock('../src/lib/camera', () => ({
  listCameras: async () => [],
}));

vi.mock('../src/components/LookEditor', () => ({
  LookEditor: () => null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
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

function mockAdminData(serverHostname = '') {
  vi.spyOn(api, 'adminVerify').mockResolvedValue(true);
  vi.spyOn(api, 'adminListEvents').mockResolvedValue([
    { id: 'evt1', name: 'Event One', createdAt: '2026-01-01', code: 'abc123', photoCount: 2, active: true },
    { id: 'evt2', name: 'Event Two', createdAt: '2026-01-02', code: 'def456', photoCount: 0, active: false },
  ]);
  vi.spyOn(api, 'getBackgrounds').mockResolvedValue([]);
  vi.spyOn(api, 'adminListPhotos').mockResolvedValue([]);
  vi.spyOn(api, 'adminEmailQueue').mockResolvedValue([]);
  vi.spyOn(api, 'adminImmichStatus').mockResolvedValue({ ok: false, configured: false, albumId: '' });
  vi.spyOn(api, 'adminServerHostname').mockResolvedValue({ hostname: serverHostname });
}

describe('AdminScreen layout', () => {
  it('renders event selector, event groupings, and global settings', async () => {
    mockAdminData();
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AdminScreen, { config, onConfigChanged: () => {}, onExit: () => {} }));
      await flush();
    });

    expect(container.textContent).toContain('Event Layout');
    expect(container.textContent).toContain('Photo Library');
    expect(container.textContent).toContain('Integrations');
    expect(container.textContent).toContain('Guest Features');
    expect(container.textContent).toContain('Server');
    expect(container.textContent).toContain('Admin');
    expect(container.textContent).toContain('Camera');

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

  it('saves the server hostname on blur', async () => {
    mockAdminData('old.example.com');
    const setSpy = vi.spyOn(api, 'adminSetServerHostname').mockResolvedValue({ hostname: 'new.example.com' });
    const config = toPublicConfig(defaultConfig());
    await act(async () => {
      root.render(createElement(AdminScreen, { config, onConfigChanged: () => {}, onExit: () => {} }));
      await flush();
    });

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
});
