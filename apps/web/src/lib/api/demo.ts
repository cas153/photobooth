/**
 * Bundled example Event for the headless demo.
 *
 * The demo uses the same shared contracts and guest pipeline as a real booth,
 * but serves a bundled copy of the Party theme and Party sticker pack from
 * `apps/web/public/demo/` and disables every server-backed feature (photo
 * storage, email, Immich, event links, admin writes).
 */

import {
  defaultConfig,
  toPublicConfig,
  type BackgroundItem,
  type PhotoTemplate,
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

const PARTY_THEME_PREFIX = './demo/themes/party/';
const PARTY_STICKERS_PREFIX = './demo/stickers/party/';

const DEMO_THEME_BACKDROPS: ThemeAsset[] = [
  { id: 'party-collage-base', name: 'Party Collage Base', url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base.png` },
  { id: 'party-collage-base-landscape', name: 'Party Collage Base Landscape', url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base-landscape.png` },
  { id: 'party-balloon-wall', name: 'Balloon Wall', url: `${PARTY_THEME_PREFIX}backdrops/party-balloon-wall.png` },
  { id: 'party-disco', name: 'Disco', url: `${PARTY_THEME_PREFIX}backdrops/party-disco.png` },
  { id: 'party-neon-club', name: 'Neon Club', url: `${PARTY_THEME_PREFIX}backdrops/party-neon-club.png` },
  { id: 'party-rooftop-night', name: 'Rooftop Night', url: `${PARTY_THEME_PREFIX}backdrops/party-rooftop-night.png` },
  { id: 'party-tinsel-curtain', name: 'Tinsel Curtain', url: `${PARTY_THEME_PREFIX}backdrops/party-tinsel-curtain.png` },
];

const DEMO_THEME_FRAMES: ThemeAsset[] = [
  { id: 'party-portrait-1', name: 'Party Single Portrait Frame', url: `${PARTY_THEME_PREFIX}frames/party-portrait-1.png` },
  { id: 'party-classic-3', name: 'Party Classic 3-Photo Frame', url: `${PARTY_THEME_PREFIX}frames/party-classic-3.png` },
  { id: 'party-strip-4', name: 'Party Photo Booth Strip Frame', url: `${PARTY_THEME_PREFIX}frames/party-strip-4.png` },
  { id: 'party-landscape-1', name: 'Party Single Landscape Frame', url: `${PARTY_THEME_PREFIX}frames/party-landscape-1.png` },
  { id: 'party-landscape-3', name: 'Party Landscape 3-Photo Frame', url: `${PARTY_THEME_PREFIX}frames/party-landscape-3.png` },
];

/** Backdrop catalog bundled from the Party theme for the headless demo. */
export const DEMO_BACKDROPS: BackgroundItem[] = DEMO_THEME_BACKDROPS.map((backdrop) => ({
  id: `party/${backdrop.id}`,
  name: `Party — ${backdrop.name}`,
  url: backdrop.url,
}));

/** Photo templates bundled from the Party theme for the headless demo. */
export const DEMO_PHOTO_TEMPLATES: PhotoTemplate[] = [
  {
    id: 'party-portrait-1',
    name: 'Party Single Portrait',
    description: 'One large portrait in a glossy party frame.',
    packId: 'party',
    backdrop: {
      id: 'party-collage-base',
      file: 'backdrops/party-collage-base.png',
      url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base.png`,
      width: 1200,
      height: 1800,
    },
    photos: [{ x1: 150, y1: 250, x2: 1050, y2: 1430, fit: 'cover' }],
    foregrounds: [
      {
        id: 'party-portrait-1',
        file: 'frames/party-portrait-1.png',
        url: `${PARTY_THEME_PREFIX}frames/party-portrait-1.png`,
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 1800,
      },
    ],
  },
  {
    id: 'party-classic-3',
    name: 'Party Classic 3-Photo',
    description: 'Three photos in a glossy party frame.',
    packId: 'party',
    backdrop: {
      id: 'party-collage-base',
      file: 'backdrops/party-collage-base.png',
      url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base.png`,
      width: 1200,
      height: 1800,
    },
    photos: [
      { x1: 120, y1: 240, x2: 575, y2: 780, fit: 'cover' },
      { x1: 625, y1: 240, x2: 1080, y2: 780, fit: 'cover' },
      { x1: 120, y1: 830, x2: 1080, y2: 1430, fit: 'cover' },
    ],
    foregrounds: [
      {
        id: 'party-classic-3',
        file: 'frames/party-classic-3.png',
        url: `${PARTY_THEME_PREFIX}frames/party-classic-3.png`,
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 1800,
      },
    ],
  },
  {
    id: 'party-strip-4',
    name: 'Party Photo Booth Strip',
    description: 'Four photos stacked in a classic photo booth strip with party decorations.',
    packId: 'party',
    backdrop: {
      id: 'party-collage-base',
      file: 'backdrops/party-collage-base.png',
      url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base.png`,
      width: 1200,
      height: 1800,
    },
    photos: [
      { x1: 290, y1: 110, x2: 910, y2: 420, fit: 'cover' },
      { x1: 290, y1: 460, x2: 910, y2: 770, fit: 'cover' },
      { x1: 290, y1: 810, x2: 910, y2: 1120, fit: 'cover' },
      { x1: 290, y1: 1160, x2: 910, y2: 1470, fit: 'cover' },
    ],
    foregrounds: [
      {
        id: 'party-strip-4',
        file: 'frames/party-strip-4.png',
        url: `${PARTY_THEME_PREFIX}frames/party-strip-4.png`,
        x1: 0,
        y1: 0,
        x2: 1200,
        y2: 1800,
      },
    ],
  },
  {
    id: 'party-landscape-1',
    name: 'Party Single Landscape',
    description: 'One large landscape photo in a glossy party frame.',
    packId: 'party',
    backdrop: {
      id: 'party-collage-base-landscape',
      file: 'backdrops/party-collage-base-landscape.png',
      url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base-landscape.png`,
      width: 1800,
      height: 1200,
    },
    photos: [{ x1: 164, y1: 100, x2: 1636, y2: 928, fit: 'cover' }],
    foregrounds: [
      {
        id: 'party-landscape-1',
        file: 'frames/party-landscape-1.png',
        url: `${PARTY_THEME_PREFIX}frames/party-landscape-1.png`,
        x1: 0,
        y1: 0,
        x2: 1800,
        y2: 1200,
      },
    ],
  },
  {
    id: 'party-landscape-3',
    name: 'Party Landscape 3-Photo',
    description: 'Three landscape photos, one large and two smaller, in a glossy party frame.',
    packId: 'party',
    backdrop: {
      id: 'party-collage-base-landscape',
      file: 'backdrops/party-collage-base-landscape.png',
      url: `${PARTY_THEME_PREFIX}backdrops/party-collage-base-landscape.png`,
      width: 1800,
      height: 1200,
    },
    photos: [
      { x1: 126, y1: 120, x2: 1150, y2: 696, fit: 'cover' },
      { x1: 1194, y1: 120, x2: 1674, y2: 390, fit: 'cover' },
      { x1: 1194, y1: 426, x2: 1674, y2: 696, fit: 'cover' },
    ],
    foregrounds: [
      {
        id: 'party-landscape-3',
        file: 'frames/party-landscape-3.png',
        url: `${PARTY_THEME_PREFIX}frames/party-landscape-3.png`,
        x1: 0,
        y1: 0,
        x2: 1800,
        y2: 1200,
      },
    ],
  },
];

/** Party theme pack bundled for the headless demo. */
export const DEMO_THEME: ThemePack = {
  id: 'party',
  name: 'Party',
  description: 'Neon pink, purple and blue with glossy balloons, disco balls and confetti.',
  version: '1.0.0',
  backdrops: DEMO_THEME_BACKDROPS,
  frames: DEMO_THEME_FRAMES,
  photoTemplates: DEMO_PHOTO_TEMPLATES,
};

/** Party sticker pack bundled for the headless demo. */
export const DEMO_STICKER_PACKS: StickerPack[] = [
  {
    id: 'party',
    name: 'Party',
    stickers: [
      { id: 'party/balloons.png', name: 'Balloons', url: `${PARTY_STICKERS_PREFIX}balloons.png` },
      { id: 'party/confetti.png', name: 'Confetti', url: `${PARTY_STICKERS_PREFIX}confetti.png` },
      { id: 'party/crown.png', name: 'Crown', url: `${PARTY_STICKERS_PREFIX}crown.png` },
      { id: 'party/disco-ball.png', name: 'Disco Ball', url: `${PARTY_STICKERS_PREFIX}disco-ball.png` },
      { id: 'party/flower.png', name: 'Flower', url: `${PARTY_STICKERS_PREFIX}flower.png` },
      { id: 'party/heart.png', name: 'Heart', url: `${PARTY_STICKERS_PREFIX}heart.png` },
      { id: 'party/lets-party.png', name: 'Lets Party', url: `${PARTY_STICKERS_PREFIX}lets-party.png` },
      { id: 'party/lightning.png', name: 'Lightning', url: `${PARTY_STICKERS_PREFIX}lightning.png` },
      { id: 'party/moon-star.png', name: 'Moon Star', url: `${PARTY_STICKERS_PREFIX}moon-star.png` },
      { id: 'party/party-blower.png', name: 'Party Blower', url: `${PARTY_STICKERS_PREFIX}party-blower.png` },
      { id: 'party/party-hat.png', name: 'Party Hat', url: `${PARTY_STICKERS_PREFIX}party-hat.png` },
      { id: 'party/shutter-shades.png', name: 'Shutter Shades', url: `${PARTY_STICKERS_PREFIX}shutter-shades.png` },
      { id: 'party/star-glasses.png', name: 'Star Glasses', url: `${PARTY_STICKERS_PREFIX}star-glasses.png` },
      { id: 'party/star.png', name: 'Star', url: `${PARTY_STICKERS_PREFIX}star.png` },
      { id: 'party/sunglasses.png', name: 'Sunglasses', url: `${PARTY_STICKERS_PREFIX}sunglasses.png` },
    ],
  },
];

/** Event identity served by the headless demo. */
export const DEMO_EVENT_INFO: EventInfo = {
  id: 'demo-event',
  name: 'BoothStack Demo',
  code: 'demo',
  serverHostname: '',
};

/** Admin event metadata served by the headless demo. */
export const DEMO_EVENT_META: EventMeta = {
  id: 'demo-event',
  name: 'BoothStack Demo',
  createdAt: '2026-01-01T00:00:00.000Z',
  code: 'demo',
  photoCount: 0,
  active: true,
};

const baseConfig = toPublicConfig(defaultConfig());

/** Example Event config: Camera Effects, stickers, Photo templates, and chroma Cutout enabled. */
export const demoConfig: PublicConfig = {
  ...baseConfig,
  title: 'BoothStack Demo',
  theme: {
    ...baseConfig.theme,
    menuBackground: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 55%, #9d174d 100%)',
  },
  behavior: {
    ...baseConfig.behavior,
    cameraEffectsEnabled: true,
    stickersEnabled: true,
    backdropChangeAllowed: true,
    defaultCutoutMode: 'chroma',
    defaultBackdropId: 'party/party-balloon-wall',
    aiSegmentationEnabled: true,
    countdownSeconds: 3,
    autoSnap: false,
  },
  camera: {
    deviceId: 'demo',
    mirror: true,
    defaultCameraEffect: 'none',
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
  photoTemplates: {
    activeThemePackId: 'party',
    activeTemplateIds: [
      'party-portrait-1',
      'party-classic-3',
      'party-strip-4',
      'party-landscape-1',
      'party-landscape-3',
    ],
  },
  stickerPacks: {
    activePackIds: undefined,
  },
};

/** Guest-facing Booth API backed by bundled demo data. */
export const demoBoothApi: BoothApi = {
  getConfig: async () => demoConfig,
  getEventInfo: async () => DEMO_EVENT_INFO,
  getBackdrops: async () => DEMO_BACKDROPS,
  getStickerPacks: async () => DEMO_STICKER_PACKS,
  getThemes: async () => [DEMO_THEME],
  getPhotoTemplates: async () => DEMO_PHOTO_TEMPLATES,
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

/** Read-only admin API backed by bundled demo data. */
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
