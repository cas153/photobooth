import { describe, expect, it } from 'vitest';
import { validateCollageTemplate } from '@boothstack/shared';
import {
  DEMO_COLLAGES,
  DEMO_THEME,
  demoAdminApi,
  demoBoothApi,
  demoConfig,
} from '../src/lib/api/demo';

describe('headless demo event', () => {
  it('serves a self-contained event config and catalogs', async () => {
    const config = await demoBoothApi.getConfig();
    expect(config.title).toBe('BoothStack Demo');
    expect(config.behavior.defaultBackgroundMode).toBe('chroma');
    expect(config.behavior.defaultBackgroundId).toBe('demo-party');
    expect(config.collage.activeTemplateIds).toEqual(['demo-party-3', 'demo-portrait-1']);

    const backgrounds = await demoBoothApi.getBackgrounds();
    expect(backgrounds.some((b) => b.id === config.behavior.defaultBackgroundId)).toBe(true);

    const themes = await demoBoothApi.getThemes();
    expect(themes).toHaveLength(1);
    expect(themes[0].id).toBe('demo-party');
    expect(themes[0].backgrounds.length).toBeGreaterThan(0);
    expect(themes[0].frames.length).toBeGreaterThan(0);
    expect(themes[0].stickers.length).toBeGreaterThan(0);

    const collages = await demoBoothApi.getCollages();
    expect(collages).toEqual(DEMO_COLLAGES);
    expect(collages).toHaveLength(2);
    for (const collage of collages) {
      expect(validateCollageTemplate(collage)).toEqual([]);
    }

    const stickerPacks = await demoBoothApi.getStickerPacks();
    expect(stickerPacks.length).toBeGreaterThan(0);
    expect(stickerPacks[0].stickers.length).toBeGreaterThan(0);

    const eventInfo = await demoBoothApi.getEventInfo();
    expect(eventInfo.code).toBe('demo');
    expect(eventInfo.serverHostname).toBe('');
  });

  it('uses demo assets referenced by the bundled theme', () => {
    expect(DEMO_THEME.collages).toHaveLength(2);
    expect(DEMO_THEME.backgrounds.every((asset) => asset.url.startsWith('./demo/'))).toBe(true);
    expect(DEMO_THEME.frames.every((asset) => asset.url.startsWith('./demo/'))).toBe(true);
    expect(DEMO_THEME.stickers.every((asset) => asset.url.startsWith('./demo/'))).toBe(true);
  });

  it('disables server-backed guest features', async () => {
    await expect(
      demoBoothApi.uploadPhoto(new Blob(['x']), {
        sessionId: 'demo-session',
        seq: 1,
        camera: 'Demo camera',
        cameraId: 'demo',
      }),
    ).rejects.toThrow(/Booth Server/);

    await expect(demoBoothApi.emailPhoto('demo-photo', 'guest@example.com')).rejects.toThrow(/Booth Server/);

    const immich = await demoBoothApi.uploadPhotoToImmich('demo-photo');
    expect(immich.skipped).toBe(true);
    expect(immich.uploaded).toBe(false);
  });

  it('exposes read-only admin data and rejects mutations', async () => {
    const events = await demoAdminApi.adminListEvents('');
    expect(events).toHaveLength(1);
    expect(events[0].active).toBe(true);
    expect(events[0].photoCount).toBe(0);
    expect(await demoAdminApi.adminListPhotos('')).toEqual([]);

    await expect(demoAdminApi.adminUpdateConfig('', { title: 'Changed' })).rejects.toThrow(/Booth Server/);
    await expect(demoAdminApi.adminSetCode('', '1234')).rejects.toThrow(/Booth Server/);
    await expect(demoAdminApi.adminCreateEvent('', 'Another event')).rejects.toThrow(/Booth Server/);
    await expect(demoAdminApi.adminDeletePhoto('', 'demo-photo')).rejects.toThrow(/Booth Server/);
  });
});
