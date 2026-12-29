/**
 * @photobooth/shared — frozen contract types shared by server and web.
 *
 * Single-writer rule (see agent-design.md): only this package defines the
 * shapes; apps send change requests rather than editing locally.
 */

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

export type CameraKind = 'webcam' | 'uvc' | 'ptp';

export interface CameraInfo {
  id: string;
  kind: CameraKind;
  label: string;
  capabilities: {
    preview: boolean;
    stills: boolean;
    maxStill?: { w: number; h: number };
  };
}

/** Minimal capture abstraction so a future gphoto2/PTP bridge can slot in. */
export interface CaptureSource {
  listDevices(): Promise<CameraInfo[]>;
  open(id: string): Promise<{ previewUrl?: string }>;
  capture(): Promise<Photo>;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Photos & storage
// ---------------------------------------------------------------------------

export type PhotoMime = 'image/jpeg' | 'image/png';

export interface Photo {
  id: string;
  sessionId: string;
  seq: number;
  /** Server-relative URL once stored, e.g. /photos/<id>.jpg */
  file: string;
  mime: PhotoMime;
  capturedAt: string;
  camera: CameraInfo;
  sha256?: string;
}

export interface StoredPhoto extends Photo {
  bytes: number;
  /** Immich asset id once exported (see ADR 0004). */
  immichAssetId?: string;
  /**
   * Secret returned once at upload; required (x-delete-token) for the guest
   * to delete their own photo without the admin code.
   */
  deleteToken?: string;
}

// ---------------------------------------------------------------------------
// Email queue (durable, JSON-file backed — see ADR 0004)
// ---------------------------------------------------------------------------

export type EmailStatus = 'queued' | 'sending' | 'sent' | 'failed';

export interface EmailQueueEntry {
  id: string;
  photoId: string;
  photoFile: string;
  email: string;
  status: EmailStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
}

// ---------------------------------------------------------------------------
// Config (admin-editable; persisted to data/config.json)
// ---------------------------------------------------------------------------

export type BackgroundMode = 'none' | 'chroma' | 'ai';

export interface ThemeConfig {
  /** Button color: primary buttons and call-to-action controls. */
  primary: string;
  /** Highlight color: focus borders, active states, and accent details. */
  accent: string;
  /** Attract-screen text color. */
  text: string;
  /** Attract-screen / menu background: a color or /backgrounds/<file> path. */
  menuBackground: string;
}

export interface BehaviorConfig {
  filtersEnabled: boolean;
  stickersEnabled: boolean;
  /** Guests may change the background themselves. */
  backgroundChangeAllowed: boolean;
  /** Default background mode for new sessions. */
  defaultBackgroundMode: BackgroundMode;
  /** Default background image id ('none' for original camera view). */
  defaultBackgroundId: string;
  /** Chroma key color as #rrggbb (default chroma green). */
  chromaKeyColor: string;
  /** 0..1 — higher keys out more of the backdrop. */
  chromaTolerance: number;
  /** 0..1 — edge softness of the chroma key ramp (feathered cutouts). */
  chromaSoftness: number;
  /**
   * Global foreground lightness applied to every photo (-100..100).
   * Admin-tuned via the look visual editor; not guest-configurable.
   */
  brightness: number;
  /** MediaPipe AI segmentation available (requires model load). */
  aiSegmentationEnabled: boolean;
  /**
   * AI cutout edge sharpness (0..100, default 50): hardness of the
   * segmentation-mask edge. Admin-tuned in the look editor; applied to
   * every AI-cutout photo.
   */
  aiEdgeSharpness: number;
  /**
   * AI cutout strength (0..100, default 70): how solidly uncertain,
   * low-confidence mask regions are kept (halo vs. tight cutout).
   */
  aiEdgeStrength: number;
  /** Seconds for the countdown before capture. */
  countdownSeconds: number;
  /** Automatically start the countdown and capture without a shutter press. */
  autoSnap: boolean;
}

export interface CameraConfig {
  /** Preferred device id from enumerateDevices(); '' = let the browser pick. */
  deviceId: string;
  /** Mirror the preview/capture (typical for front-facing cameras). */
  mirror: boolean;
  /** Default color filter applied on top of the camera feed. */
  colorFilter: string;
}

export interface ImmichConfig {
  enabled: boolean;
  baseUrl: string;
  albumId: string;
}

export interface SmtpConfig {
  enabled: boolean;
  from: string;
  subject: string;
  /** Body text; {photo} is replaced with the download URL when public. */
  body: string;
}

export interface CollageConfig {
  /** Active theme pack id ('' = no specific pack; all packs may be used). */
  activeThemePackId: string;
  /** Collage template ids the guest may pick. Empty = legacy single-photo flow. */
  activeTemplateIds: string[];
}

export interface StickerPackConfig {
  /**
   * Sticker pack ids enabled for the event. Omitted (undefined) means all
   * packs are available; an explicit empty array disables all packs.
   */
  activePackIds?: string[];
}

export interface AppConfig {
  /**
   * Admin code hash. Booth-global now: the live value lives in data/state.json
   * (shared across events), so per-event configs normally omit it. Optional for
   * backward compatibility with pre-events config.json files.
   */
  adminCodeHash?: string;
  title: string;
  theme: ThemeConfig;
  behavior: BehaviorConfig;
  camera: CameraConfig;
  immich: ImmichConfig;
  smtp: SmtpConfig;
  collage: CollageConfig;
  /** Event-level sticker pack selection. Omitted = all packs available. */
  stickerPacks?: StickerPackConfig;
}

/** One booth event: its own config + photo library, listed in the admin menu. */
export interface EventMeta {
  id: string;
  /** Display name (the event's config title). */
  name: string;
  createdAt: string;
  /** Unique tinyurl-style short code (6 chars, a-z0-9) for the /e/<code> URL. */
  code: string;
  /** Stored photos in this event (from its photos index). */
  photoCount: number;
  /** Whether this is the event the booth currently uses. */
  active: boolean;
}

/** Public event identity for the current user's selected event. */
export interface EventInfo {
  id: string;
  name: string;
  /** Short code used by the /e/<code> event link. */
  code: string;
  /** Configured booth hostname for event links/QR codes (empty = page origin). */
  serverHostname: string;
}

/** Booth-global server settings. */
export interface ServerInfo {
  hostname: string;
}

export interface ServerHostnameRequest {
  hostname: string;
}


export const DEFAULT_ADMIN_CODE = '0000';

export function defaultConfig(adminCodeHash?: string): AppConfig {
  return {
    adminCodeHash,
    title: 'Photobooth',
    theme: {
      primary: '#e11d48',
      accent: '#f59e0b',
      text: '#f8fafc',
      menuBackground: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #4c1d95 100%)',
    },
    behavior: {
      filtersEnabled: true,
      stickersEnabled: true,
      backgroundChangeAllowed: true,
      defaultBackgroundMode: 'none',
      defaultBackgroundId: 'none',
      chromaKeyColor: '#00b140',
      chromaTolerance: 0.35,
      chromaSoftness: 0.15,
      brightness: 0,
      aiSegmentationEnabled: true,
      aiEdgeSharpness: 50,
      aiEdgeStrength: 70,
      countdownSeconds: 3,
      autoSnap: false,
    },
    camera: {
      deviceId: '',
      mirror: true,
      colorFilter: 'none',
    },
    immich: {
      enabled: false,
      baseUrl: '',
      albumId: '',
    },
    smtp: {
      enabled: false,
      from: '',
      subject: 'Your photobooth photo 📸',
      body: 'Here is your photo from the booth! Open the link to view it.',
    },
    collage: {
      activeThemePackId: 'wedding',
      activeTemplateIds: ['wedding-classic-3', 'wedding-portrait-1'],
    },
    stickerPacks: {
      activePackIds: undefined,
    },
  };
}

// ---------------------------------------------------------------------------
// Content catalogs (backgrounds / stickers served from disk)
// ---------------------------------------------------------------------------

export interface BackgroundItem {
  id: string;
  name: string;
  url: string;
}

export interface StickerPack {
  id: string;
  name: string;
  stickers: { id: string; name: string; url: string }[];
}

export interface ThemeAsset {
  id: string;
  name: string;
  url: string;
}

export interface CollageBackground {
  id: string;
  file: string;
  url: string;
  width: number;
  height: number;
}

export interface CollagePhotoSlot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fit?: 'cover' | 'contain';
  label?: string;
}

export interface CollageForeground {
  id?: string;
  file: string;
  url: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CollageTemplate {
  id: string;
  name: string;
  description?: string;
  packId: string;
  background: CollageBackground;
  photos: CollagePhotoSlot[];
  foregrounds: CollageForeground[];
}

export interface ThemePack {
  id: string;
  name: string;
  description: string;
  version: string;
  backgrounds: ThemeAsset[];
  frames: ThemeAsset[];
  stickers: ThemeAsset[];
  collages: CollageTemplate[];
}

/** Validate a resolved collage template (1–5 slots, in-bounds rects). */
export function validateCollageTemplate(template: CollageTemplate): string[] {
  const errors: string[] = [];
  if (!template.id) errors.push('template id is required');
  if (!template.name) errors.push('template name is required');
  if (!template.background) {
    errors.push('background is required');
  } else {
    if (!Number.isInteger(template.background.width) || template.background.width <= 0) {
      errors.push('background width must be a positive integer');
    }
    if (!Number.isInteger(template.background.height) || template.background.height <= 0) {
      errors.push('background height must be a positive integer');
    }
  }
  const photos = template.photos ?? [];
  if (photos.length < 1 || photos.length > 5) {
    errors.push('photos must contain 1–5 slots');
  }
  const checkRect = (rect: { x1: number; y1: number; x2: number; y2: number }, label: string) => {
    if (![rect.x1, rect.y1, rect.x2, rect.y2].every((v) => Number.isFinite(v))) {
      errors.push(`${label}: coordinates must be numbers`);
      return;
    }
    if (rect.x1 >= rect.x2 || rect.y1 >= rect.y2) {
      errors.push(`${label}: x1<x2 and y1<y2 are required`);
    }
    if (template.background) {
      const { width, height } = template.background;
      if (rect.x1 < 0 || rect.y1 < 0 || rect.x2 > width || rect.y2 > height) {
        errors.push(`${label}: rectangle is outside the background bounds`);
      }
    }
  };
  photos.forEach((slot, i) => checkRect(slot, `photos[${i}]`));
  (template.foregrounds ?? []).forEach((fg, i) => checkRect(fg, `foregrounds[${i}]`));
  return errors;
}

// ---------------------------------------------------------------------------
// API envelopes
// ---------------------------------------------------------------------------

export interface ApiError {
  error: string;
  message?: string;
}

/** Public config handed to the booth UI (admin code never leaves the server). */
export type PublicConfig = Omit<AppConfig, 'adminCodeHash'>;

export function toPublicConfig(config: AppConfig): PublicConfig {
  const { adminCodeHash: _hash, ...rest } = config;
  return rest;
}

/** Shared email validation (server routes + guest save screen). */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

// ---------------------------------------------------------------------------
// HTTP module contracts — explicit input/output shapes for the booth API
// ---------------------------------------------------------------------------

/** Query metadata sent with a photo upload (POST /api/photos). */
export interface PhotoUploadMeta {
  sessionId: string;
  seq: number;
  camera: string;
  cameraId: string;
}

export interface PhotoUploadResult {
  photo: StoredPhoto;
  duplicate: boolean;
  /** Secret issued at upload time; required to delete the guest's own photo. */
  deleteToken: string;
}

export interface EmailPhotoRequest {
  email: string;
}

export interface EmailPhotoResult {
  queued: boolean;
  delivered: boolean;
  status: EmailStatus;
  reason?: string;
}

export interface EmailFlushResult {
  flushed: number;
  results: { id: string; ok: boolean; reason?: string }[];
}

export interface ImmichStatusResult {
  ok: boolean;
  version?: string;
  message?: string;
  configured: boolean;
  albumId: string;
}

export interface ImmichExportResult {
  uploaded: number;
  duplicates: number;
  failed: { photoId: string; error: string }[];
  albumAdded: number;
}

/** Result of uploading one finalized photo to Immich. */
export interface ImmichPhotoResult {
  uploaded: boolean;
  duplicate: boolean;
  /** True when Immich is not configured/enabled (guest flow continues). */
  skipped: boolean;
  assetId?: string;
  albumAdded: boolean;
  reason?: string;
}

export interface AdminCodeRequest {
  code: string;
}

export interface AdminVerifyResult {
  ok: true;
}

export interface EventCreateResult {
  event: EventMeta;
  config: PublicConfig;
}

export interface EventActivateResult {
  ok: true;
  config: PublicConfig;
}

export interface EventDeleteResult {
  ok: true;
  activeId: string;
  config?: PublicConfig;
}