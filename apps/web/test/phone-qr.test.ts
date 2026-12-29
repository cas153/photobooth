// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { defaultConfig, toPublicConfig } from '@photobooth/shared';
import { AttractScreen } from '../src/components/AttractScreen';
import { PhoneQrDialog } from '../src/components/PhoneQrDialog';
import { api } from '../src/lib/api';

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
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Phone QR dialog', () => {
  it('renders nothing when closed', () => {
    act(() => {
      root.render(createElement(PhoneQrDialog, { open: false, url: 'https://example.com/e/abc123', onClose: () => {} }));
    });
    expect(container.querySelector('.phone-qr-overlay')).toBeNull();
  });

  it('renders a QR image and closes manually', () => {
    const onClose = vi.fn();
    act(() => {
      root.render(createElement(PhoneQrDialog, { open: true, url: 'https://example.com/e/abc123', onClose }));
    });

    const img = container.querySelector('img.phone-qr-img') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src')).toMatch(/^data:image\/gif;base64,/);

    const url = container.querySelector('.phone-qr-url') as HTMLElement | null;
    expect(url).not.toBeNull();
    expect(url!.textContent).toBe('https://example.com/e/abc123');

    const close = container.querySelector('.phone-qr-close') as HTMLButtonElement;
    act(() => close.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('auto-closes after 30 seconds', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    act(() => {
      root.render(createElement(PhoneQrDialog, { open: true, url: 'https://example.com/e/abc123', onClose }));
    });
    expect(container.querySelector('.phone-qr-overlay')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Attract screen phone QR button', () => {
  it('shows the button and opens the dialog on click without starting the booth', async () => {
    vi.spyOn(api, 'getEventInfo').mockResolvedValue({ id: 'evt1', name: 'Test Event', code: 'abc123', serverHostname: '' });
    const onStart = vi.fn();
    const config = toPublicConfig(defaultConfig());

    await act(async () => {
      root.render(createElement(AttractScreen, { config, onStart, onAdmin: () => {} }));
      await Promise.resolve();
    });

    const button = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open On Your Phone'),
    );
    expect(button).toBeTruthy();

    await act(async () => {
      button!.click();
      await Promise.resolve();
    });

    expect(container.querySelector('.phone-qr-overlay')).not.toBeNull();
    expect(container.textContent).toContain('Open on your phone');
    expect(onStart).not.toHaveBeenCalled();

    const close = container.querySelector('.phone-qr-close') as HTMLButtonElement;
    await act(async () => {
      close.click();
    });
    expect(container.querySelector('.phone-qr-overlay')).toBeNull();
  });

  it('uses the configured server hostname for the QR link', async () => {
    vi.spyOn(api, 'getEventInfo').mockResolvedValue({
      id: 'evt1',
      name: 'Test Event',
      code: 'abc123',
      serverHostname: 'https://booth.example.com',
    });
    const config = toPublicConfig(defaultConfig());

    await act(async () => {
      root.render(createElement(AttractScreen, { config, onStart: () => {}, onAdmin: () => {} }));
      await Promise.resolve();
    });

    const button = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open On Your Phone'),
    );
    expect(button).toBeTruthy();

    await act(async () => {
      button!.click();
      await Promise.resolve();
    });

    const img = container.querySelector('img.phone-qr-img') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toContain('https://booth.example.com/e/abc123');

    const url = container.querySelector('.phone-qr-url') as HTMLElement | null;
    expect(url).not.toBeNull();
    expect(url!.textContent).toBe('https://booth.example.com/e/abc123');
  });
});
