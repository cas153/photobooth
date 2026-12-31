/**
 * Bundled example Event for the headless demo.
 *
 * The demo uses the same shared contracts and guest pipeline as a real booth,
 * but serves a small self-contained catalog and disables every server-backed
 * feature (photo storage, email, Immich, event links, admin writes).
 */

import {
  defaultConfig,
  toPublicConfig,
  type BackgroundItem,
  type CollageTemplate,
  type EventInfo,
  type EventMeta,
  type PublicConfig,
  type StickerPack,
  type ThemeAsset,
  type ThemePack,
} from '@boothstack/shared';
import type { AdminApi } from './admin';
import type { BoothApi } from './booth';

const NOT_AVAILABLE =
  'This action requires the Booth Server and is disabled in the headless demo.';

export const DEMO_BACKGROUNDS: BackgroundItem[] = [
  { id: 'demo-party', name: 'Party Stage', url: './demo/backgrounds/party-stage.svg' },
  { id: 'demo-confetti', name: 'Confetti Wall', url: './demo/backgrounds/confetti-wall.svg' },
];

const DEMO_THEME_BACKGROUNDS: ThemeAsset[] = [
  { id: 'party-stage', name: 'Party Stage', url: './demo/backgrounds/party-stage.svg' },
  { id: 'confetti-wall', name: 'Confetti Wall', url: './demo/backgrounds/confetti-wall.svg' },
];

const DEMO_FRAMES: ThemeAsset[] = [
  { id: 'party-classic-3', name: 'Party Classic 3-Photo Frame', url: './demo/frames/party-classic-3.svg' },
  { id: 'portrait-1', name: 'Portrait Frame', url: './demo/frames/portrait-1.svg' },
];

const DEMO_STICKER_ASSETS: ThemeAsset[] = [
  { id: 'star', name: 'Star', url: './demo/stickers/star.svg' },
  { id: 'confetti', name: 'Confetti', url: './demo/stickers/confetti.svg' },
  { id: 'sunglasses', name: 'Sunglasses', url: './demo/stickers/sunglasses.svg' },
];

export const DEMO_COLLAGES: CollageTemplate[] = [
  {
    id: 'demo-party-3',
    name: 'Party Classic — 3 photos',
    description: 'Three snapshots in a party frame.',
    packId: 'demo-party',
    background: {
      id: 'collage-3-base',
      file: 'backgrounds/collage-3-base.svg',
      url: './demo/backgrounds/collage-3-base.svg',
      width: 1200,
      height: 675,
    },
    photos: [
      { x1: 60, y1: 110, x2: 380, y2: 560, label: '1' },
      { x1: 420, y1: 110, x2: 780, y2: 560, label: '2' },
      { x1: 820, y1: 110, x2: 1140, y2: 560, label: '3' },
    ],
    foregrounds: [
      {
        id: 'party-frame',
        file: 'frames/party-classic-3.svg',
        url: './demo/frames/party-classic-3.svg',
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 675,
      },
    ],
  },
  {
    id: 'demo-portrait-1',
    name: 'Demo Portrait — 1 photo',
    description: 'A single portrait in a party frame.',
    packId: 'demo-party',
    background: {
      id: 'portrait-base',
      file: 'backgrounds/portrait-base.svg',
      url: './demo/backgrounds/portrait-base.svg',
      width: 900,
      height: 1200,
    },
    photos: [{ x1: 90, y1: 150, x2: 810, y2: 930, label: '1' }],
    foregrounds: [
      {
        id: 'portrait-frame',
        file: 'frames/portrait-1.svg',
        url: './demo/frames/portrait-1.svg',
        x1: 0,
        y1: 0,
        x2: 900,
        y2: 1200,
      },
    ],
  },
];

export const DEMO_THEME: ThemePack = {
  id: 'demo-party',
  name: 'Demo Party',
  description: 'Bundled example theme for the headless demo.',
  version: '1.0.0',
  backgrounds: DEMO_THEME_BACKGROUNDS,
  frames: DEMO_FRAMES,
  stickers: DEMO_STICKER_ASSETS,
  collages: DEMO_COLLAGES,
};

export const DEMO_STICKER_PACKS: StickerPack[] = [
  {
    id: 'demo-party',
    name: 'Demo Party Stickers',
    stickers: DEMO_STICKER_ASSETS.map((sticker) => ({
      id: sticker.id,
      name: sticker.name,
      url: sticker.url,
    })),
  },
];

export const DEMO_EVENT_INFO: EventInfo = {
  id: 'demo-event',
  name: 'BoothStack Demo',
  code: 'demo',
  serverHostname: '',
};

export const DEMO_EVENT_META: EventMeta = {
  id: 'demo-event',
  name: 'BoothStack Demo',
  createdAt: '2026-01-01T00:00:00.000Z',
  code: 'demo',
  photoCount: 0,
  active: true,
};

const baseConfig = toPublicConfig(defaultConfig());

/** Example Event config: filters, stickers, collage, and chroma backdrop enabled. */
export const demoConfig: PublicConfig = {
  ...baseConfig,
  title: 'BoothStack Demo',
  theme: {
    ...baseConfig.theme,
    menuBackground: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 55%, #9d174d 100%)',
  },
  behavior: {
    ...baseConfig.behavior,
    filtersEnabled: true,
    stickersEnabled: true,
    backgroundChangeAllowed: true,
    defaultBackgroundMode: 'chroma',
    defaultBackgroundId: 'demo-party',
    aiSegmentationEnabled: true,
    countdownSeconds: 3,
    autoSnap: false,
  },
  camera: {
    deviceId: 'demo',
    mirror: true,
    colorFilter: 'none',
  },
  immich: {
    enabled: false,
    baseUrl: '',
    albumId: '',
  },
  smtp: {
    ...baseConfig.smtp,
    enabled: false,
  },
  collage: {
    activeThemePackId: 'demo-party',
    activeTemplateIds: ['demo-party-3', 'demo-portrait-1'],
  },
  stickerPacks: {
    activePackIds: undefined,
  },
};

export const demoBoothApi: BoothApi = {
  getConfig: async () => demoConfig,
  getEventInfo: async () => DEMO_EVENT_INFO,
  getBackgrounds: async () => DEMO_BACKGROUNDS,
  getStickerPacks: async () => DEMO_STICKER_PACKS,
  getThemes: async () => [DEMO_THEME],
  getCollages: async () => DEMO_COLLAGES,
  uploadPhoto: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  emailPhoto: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  deletePhoto: async () => undefined,
  uploadPhotoToImmich: async () => ({
    uploaded: false,
    duplicate: false,
    skipped: true,
    albumAdded: false,
    reason: 'Immich requires the Booth Server.',
  }),
};

export const demoAdminApi: AdminApi = {
  adminVerify: async () => true,
  adminUpdateConfig: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminSetCode: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminListPhotos: async () => [],
  adminDeletePhoto: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminEmailQueue: async () => [],
  adminFlushEmails: async () => ({ flushed: 0, results: [] }),
  adminImmichStatus: async () => ({
    ok: false,
    configured: false,
    albumId: '',
    message: 'Immich requires the Booth Server.',
  }),
  adminExportImmich: async () => ({ uploaded: 0, duplicates: 0, failed: [], albumAdded: 0 }),
  adminServerHostname: async () => ({ hostname: '' }),
  adminSetServerHostname: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminListEvents: async () => [DEMO_EVENT_META],
  adminCreateEvent: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminActivateEvent: async () => {
    throw new Error(NOT_AVAILABLE);
  },
  adminDeleteEvent: async () => {
    throw new Error(NOT_AVAILABLE);
  },
};
