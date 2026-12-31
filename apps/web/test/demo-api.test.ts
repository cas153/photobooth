import { describe, expect, it } from 'vitest';
import { validatePhotoTemplate } from '@boothstack/shared';
import {
  DEMO_BACKDROPS,
  DEMO_PHOTO_TEMPLATES,
  DEMO_STICKER_PACKS,
  DEMO_THEME,
  demoAdminApi,
  demoBoothApi,
} from '../src/lib/api/demo';

describe('headless demo event', () => {
  it('serves a self-contained Party event config and catalogs', async () => {
    const config = await demoBoothApi.getConfig();
    expect(config.title).toBe('BoothStack Demo');
    expect(config.behavior.defaultCutoutMode).toBe('chroma');
    expect(config.behavior.defaultBackdropId).toBe('party/party-balloon-wall');
    expect(config.photoTemplates.activeThemePackId).toBe('party');
    expect(config.photoTemplates.activeTemplateIds).toEqual([
      'party-portrait-1',
      'party-classic-3',
      'party-strip-4',
      'party-landscape-1',
      'party-landscape-3',
    ]);

    const backdrops = await demoBoothApi.getBackdrops();
    expect(backdrops.some((b) => b.id === config.behavior.defaultBackdropId)).toBe(true);
    expect(backdrops).toHaveLength(7);

    const themes = await demoBoothApi.getThemes();
    expect(themes).toHaveLength(1);
    expect(themes[0].id).toBe('party');
    expect(themes[0].backdrops.length).toBe(7);
    expect(themes[0].frames.length).toBe(5);
    expect(themes[0].photoTemplates).toHaveLength(5);

    const templates = await demoBoothApi.getPhotoTemplates();
    expect(templates).toEqual(DEMO_PHOTO_TEMPLATES);
    expect(templates).toHaveLength(5);
    for (const template of templates) {
      expect(validatePhotoTemplate(template)).toEqual([]);
    }

    const stickerPacks = await demoBoothApi.getStickerPacks();
    expect(stickerPacks).toHaveLength(1);
    expect(stickerPacks[0].id).toBe('party');
    expect(stickerPacks[0].stickers).toHaveLength(15);

    const eventInfo = await demoBoothApi.getEventInfo();
    expect(eventInfo.code).toBe('demo');
    expect(eventInfo.serverHostname).toBe('');
  });

  it('uses bundled Party theme and sticker assets', () => {
    expect(DEMO_THEME.photoTemplates).toHaveLength(5);
    expect(
      DEMO_THEME.backdrops.every((asset) =>
        asset.url.startsWith('./demo/themes/party/backdrops/'),
      ),
    ).toBe(true);
    expect(
      DEMO_THEME.frames.every((asset) => asset.url.startsWith('./demo/themes/party/frames/')),
    ).toBe(true);
    expect(DEMO_BACKDROPS.every((asset) => asset.url.startsWith('./demo/themes/party/'))).toBe(
      true,
    );
    expect(
      DEMO_STICKER_PACKS.every((pack) =>
        pack.stickers.every((sticker) => sticker.url.startsWith('./demo/stickers/party/')),
      ),
    ).toBe(true);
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
