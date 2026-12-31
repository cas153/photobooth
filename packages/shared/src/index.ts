/**
 * @boothstack/shared — frozen contract types shared by server and web.
 *
 * Single-writer rule (see agent-design.md): only this package defines the
 * shapes; apps send change requests rather than editing locally.
 */

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

/** Camera source kinds exposed by the Booth Server. */
export type CameraKind = 'webcam' | 'uvc' | 'ptp';

/** Camera device metadata exposed by the Booth Server and web app. */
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

/** Supported photo MIME types. */
export type PhotoMime = 'image/jpeg' | 'image/png';

/** Stored photo metadata and its public file URL. */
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

/** Photo stored by the Booth Server with size, Immich, and delete metadata. */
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

/** Email queue entry lifecycle status. */
export type EmailStatus = 'queued' | 'sending' | 'sent' | 'failed';

/** Durable email-to-photo queue entry. */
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

/** Cutout method for replacing a photo's Backdrop. */
export type CutoutMode = 'none' | 'chroma' | 'ai';

/** Admin-editable attract-screen theme colors and menu background. */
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

/** Guest behavior and image-processing settings for an event. */
export interface BehaviorConfig {
  cameraEffectsEnabled: boolean;
  stickersEnabled: boolean;
  /** Guests may change the Backdrop themselves. */
  backdropChangeAllowed: boolean;
  /** Default Cutout method for new sessions. */
  defaultCutoutMode: CutoutMode;
  /** Default Backdrop id ('none' for original camera view). */
  defaultBackdropId: string;
  /** Chroma key color as #rrggbb (default chroma green). */
  chromaKeyColor: string;
  /** 0..1 — higher keys out more of the backdrop. */
  chromaTolerance: number;
  /** 0..1 — edge softness of the chroma key ramp (feathered cutouts). */
  chromaSoftness: number;
  /**
   * Global foreground lightness applied to every photo (-100..100).
   * Admin-tuned via the Stage editor; not guest-configurable.
   */
  brightness: number;
  /** MediaPipe AI segmentation available (requires model load). */
  aiSegmentationEnabled: boolean;
  /**
   * AI cutout edge sharpness (0..100, default 50): hardness of the
   * segmentation-mask edge. Admin-tuned in the Stage editor; applied to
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

/** Camera source settings for the booth. */
export interface CameraConfig {
  /** Preferred device id from enumerateDevices(); '' = let the browser pick. */
  deviceId: string;
  /** Mirror the preview/capture (typical for front-facing cameras). */
  mirror: boolean;
  /** Default Camera Effect applied on top of the camera feed. */
  defaultCameraEffect: string;
}

/** Per-event Immich export configuration. */
export interface ImmichConfig {
  enabled: boolean;
  baseUrl: string;
  albumId: string;
}

/** Email delivery configuration for guest photo requests. */
export interface SmtpConfig {
  enabled: boolean;
  from: string;
  subject: string;
  /** Body text; {photo} is replaced with the download URL when public. */
  body: string;
}

/** Active theme pack and Photo template selection for an event. */
export interface PhotoTemplateConfig {
  /** Active theme pack id ('' = no specific pack; all packs may be used). */
  activeThemePackId: string;
  /** Photo template ids the guest may pick. Empty = legacy single-photo flow. */
  activeTemplateIds: string[];
}

/** Active sticker pack selection for an event. */
export interface StickerPackConfig {
  /**
   * Sticker pack ids enabled for the event. Omitted (undefined) means all
   * packs are available; an explicit empty array disables all packs.
   */
  activePackIds?: string[];
}

/** Full per-event BoothStack configuration. */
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
  photoTemplates: PhotoTemplateConfig;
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

/** Request body for setting the booth-global server hostname. */
export interface ServerHostnameRequest {
  hostname: string;
}


/** Default admin code used when no code hash is configured. */
export const DEFAULT_ADMIN_CODE = '0000';

/** Build the default BoothStack configuration. */
export function defaultConfig(adminCodeHash?: string): AppConfig {
  return {
    adminCodeHash,
    title: 'BoothStack',
    theme: {
      primary: '#e11d48',
      accent: '#f59e0b',
      text: '#f8fafc',
      menuBackground: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #4c1d95 100%)',
    },
    behavior: {
      cameraEffectsEnabled: true,
      stickersEnabled: true,
      backdropChangeAllowed: true,
      defaultCutoutMode: 'none',
      defaultBackdropId: 'none',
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
      defaultCameraEffect: 'none',
    },
    immich: {
      enabled: false,
      baseUrl: '',
      albumId: '',
    },
    smtp: {
      enabled: false,
      from: '',
      subject: 'Your BoothStack photo 📸',
      body: 'Here is your photo from the booth! Open the link to view it.',
    },
    photoTemplates: {
      activeThemePackId: 'wedding',
      activeTemplateIds: ['wedding-classic-3', 'wedding-portrait-1'],
    },
    stickerPacks: {
      activePackIds: undefined,
    },
  };
}

// ---------------------------------------------------------------------------
// Content catalogs (Backdrops / stickers served from disk)
// ---------------------------------------------------------------------------

/** Backdrop image item served from the content catalog. */
export interface BackgroundItem {
  id: string;
  name: string;
  url: string;
}

/** Sticker pack with its individual sticker items. */
export interface StickerPack {
  id: string;
  name: string;
  stickers: { id: string; name: string; url: string }[];
}

/** Named asset (Backdrop or frame) in a theme pack. */
export interface ThemeAsset {
  id: string;
  name: string;
  url: string;
}

/** Backdrop image metadata for a Photo template. */
export interface PhotoTemplateBackdrop {
  id: string;
  file: string;
  url: string;
  width: number;
  height: number;
}

/** Rectangle where a captured photo is placed in a Photo template. */
export interface PhotoTemplateSlot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fit?: 'cover' | 'contain';
  label?: string;
}

/** Foreground frame overlay placed over a Photo template. */
export interface PhotoTemplateForeground {
  id?: string;
  file: string;
  url: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Photo template definition with Backdrop, photo slots, and foregrounds. */
export interface PhotoTemplate {
  id: string;
  name: string;
  description?: string;
  packId: string;
  backdrop: PhotoTemplateBackdrop;
  photos: PhotoTemplateSlot[];
  foregrounds: PhotoTemplateForeground[];
}

/** Theme pack containing Backdrops, frames, and Photo templates. */
export interface ThemePack {
  id: string;
  name: string;
  description: string;
  version: string;
  backdrops: ThemeAsset[];
  frames: ThemeAsset[];
  photoTemplates: PhotoTemplate[];
}

/** Validate a resolved Photo template (1–5 slots, in-bounds rects). */
export function validatePhotoTemplate(template: PhotoTemplate): string[] {
  const errors: string[] = [];
  if (!template.id) errors.push('template id is required');
  if (!template.name) errors.push('template name is required');
  if (!template.backdrop) {
    errors.push('backdrop is required');
  } else {
    if (!Number.isInteger(template.backdrop.width) || template.backdrop.width <= 0) {
      errors.push('backdrop width must be a positive integer');
    }
    if (!Number.isInteger(template.backdrop.height) || template.backdrop.height <= 0) {
      errors.push('backdrop height must be a positive integer');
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
    if (template.backdrop) {
      const { width, height } = template.backdrop;
      if (rect.x1 < 0 || rect.y1 < 0 || rect.x2 > width || rect.y2 > height) {
        errors.push(`${label}: rectangle is outside the backdrop bounds`);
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

/** Standard API error envelope. */
export interface ApiError {
  error: string;
  message?: string;
}

/** Public config handed to the booth UI (admin code never leaves the server). */
export type PublicConfig = Omit<AppConfig, 'adminCodeHash'>;

/** Strip the admin code hash before sending config to the Booth Web App. */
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

/** Result of uploading a stored photo. */
export interface PhotoUploadResult {
  photo: StoredPhoto;
  duplicate: boolean;
  /** Secret issued at upload time; required to delete the guest's own photo. */
  deleteToken: string;
}

/** Request body for emailing a stored photo to the guest. */
export interface EmailPhotoRequest {
  email: string;
}

/** Result of requesting email delivery for a stored photo. */
export interface EmailPhotoResult {
  queued: boolean;
  delivered: boolean;
  status: EmailStatus;
  reason?: string;
}

/** Result of flushing pending queued emails. */
export interface EmailFlushResult {
  flushed: number;
  results: { id: string; ok: boolean; reason?: string }[];
}

/** Result of checking the Immich connection and configuration. */
export interface ImmichStatusResult {
  ok: boolean;
  version?: string;
  message?: string;
  configured: boolean;
  albumId: string;
}

/** Result of a bulk Immich export batch. */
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

/** Request body for changing the admin code. */
export interface AdminCodeRequest {
  code: string;
}

/** Result of verifying the admin code. */
export interface AdminVerifyResult {
  ok: true;
}

/** Result of creating a new event. */
export interface EventCreateResult {
  event: EventMeta;
  config: PublicConfig;
}

/** Result of activating an event for the requesting user. */
export interface EventActivateResult {
  ok: true;
  config: PublicConfig;
}

/** Result of deleting an event. */
export interface EventDeleteResult {
  ok: true;
  activeId: string;
  config?: PublicConfig;
}