# Modules

This file lists the frontend and backend modules separately and names each module's boundary. **Keep it current:** when you add, remove, or rename a module, or change an exported interface, API route, config shape, or storage path, update this file and [`glossary.md`](glossary.md) in the same change. The goal is to prevent messy interfaces and code smells.

## Frontend — Booth Web App (`apps/web`)

| Module | Path | Responsibility |
|---|---|---|
| Booth Web App shell | `apps/web/src/App.tsx` | Loads public config, owns the stage state (`attract`, `template`, `camera`, `editor`, `save`), idle reset, admin hash route, and collage orchestration. |
| Guest state | `apps/web/src/lib/booth.ts` | Typed guest-session state (`BoothState`) shared by booth screens. |
| Attract screen | `apps/web/src/components/AttractScreen.tsx` | Themed title screen, “tap to start”, admin entry, and Open On Your Phone QR dialog (hidden when the Booth Server capability is absent). |
| Photo template picker | `apps/web/src/components/TemplateScreen.tsx` | Lists the Event's active Photo templates; falls back to the single-photo flow when no templates are active. |
| Camera screen | `apps/web/src/components/CameraScreen.tsx` | Live preview, Backdrop picker, configurable countdown, shutter, and capture → editor. |
| Editor screen | `apps/web/src/components/EditorScreen.tsx` | Konva sticker editor, Camera Effects chips, Backdrop changes, retake/done. |
| Save screen | `apps/web/src/components/SaveScreen.tsx` | Uploads the finished photo, offers email delivery, local download, retry, and next guest. In the headless demo it skips upload/email and keeps local download. |
| Admin screen | `apps/web/src/components/AdminScreen.tsx` | Host admin UI: choose Event, edit Event tabs (Attract, Guest, Templates, Photos, Export), global settings (Camera, Server, Admin). Read-only in the headless demo (banner, disabled mutation fieldsets). |
| Stage editor | `apps/web/src/components/LookEditor.tsx` | Live preview controls for Stage brightness, chroma key, and AI edge tuning. (The filename is legacy; the UI concept is Stage.) |
| Phone QR dialog | `apps/web/src/components/PhoneQrDialog.tsx` | Shows the Event URL as a QR code for opening the Event on a phone. |
| Collage preview | `apps/web/src/components/CollagePreview.tsx` | Renders a Photo template's slots and frame overlays in the admin/template UI. |
| Attract preview | `apps/web/src/components/AttractPreview.tsx` | Admin preview of the Attract screen. |
| Active Backdrop preview | `apps/web/src/components/ActiveBackgroundPreview.tsx` | Admin preview of the active Backdrop. |
| Camera hooks | `apps/web/src/hooks/useCameraSession.ts`, `useCountdown.ts`, `useBackgroundImage.ts` | Camera session lifecycle, countdown state, and Backdrop image loading. |
| Editor hooks | `apps/web/src/hooks/useEditorPhoto.ts`, `useStickerImages.ts`, `useStickers.ts` | Editor photo processing, sticker image loading, and sticker state. |
| Upload/size hooks | `apps/web/src/hooks/usePhotoUpload.ts`, `useStageSize.ts` | Photo upload state and responsive stage sizing. |
| API client | `apps/web/src/lib/api.ts`, `apps/web/src/lib/api/*` | Typed client for guest and admin `/api/*` endpoints. `api.ts` selects the real or demo implementation and exposes `api.capabilities`. |
| API capabilities | `apps/web/src/lib/api/types.ts` | `ApiCapabilities` flags (`server`, `storage`, `sharing`, `adminWrites`) used to degrade server-backed features. |
| Demo API / data | `apps/web/src/lib/api/demo.ts` | Bundled example Event config, Theme pack, Photo templates, sticker packs, and serverless API stubs. |
| Demo mode detection | `apps/web/src/lib/demo-mode.ts` | Detects the headless demo via `--mode demo`, `?demo=event`, or `?headless=1`. |
| Demo assets | `apps/web/public/demo/` | Bundled Party theme (Backdrops, frames, Photo templates) and Party sticker pack for the headless demo. |
| Camera library | `apps/web/src/lib/camera.ts` | `getUserMedia`, device enumeration, frame capture, and headless-demo auto camera with synthetic fallback. |
| Camera Effects pipeline | `apps/web/src/lib/pipeline.ts` | `FilterId`, the 10 Camera Effect presets, filter math, and filter application. |
| Image processing | `apps/web/src/lib/process.ts` | Composite rendering, masks, Backdrop replacement, and cached image loading. |
| Chroma key | `apps/web/src/lib/chroma.ts` | Chroma-key pixel math used by the Cutout path. |
| AI cutout | `apps/web/src/lib/segmenter.ts` | MediaPipe selfie segmentation loader and fallback handling. |
| Live preview | `apps/web/src/lib/live-preview.ts` | Runs the guest pipeline over live video or a sample canvas for the camera screen and Stage editor. |
| Stage look | `apps/web/src/lib/look.ts` | Normalizes `BehaviorConfig` into `LookSettings` (brightness, chroma, AI edge). |
| Photo templates | `apps/web/src/lib/collage.ts` | Photo template composition, slot math, and active-template resolution. |
| Backdrop selection | `apps/web/src/lib/background.ts` | Single source of truth for Backdrop/Cutout selection rules. |
| Editor caches | `apps/web/src/lib/photo-cache.ts` | Background image and mask caches for editor re-renders. |
| Stickers | `apps/web/src/lib/stickers.ts` | Sticker pack helpers and placement data. |
| Sounds | `apps/web/src/lib/sound.ts` | Countdown beeps and shutter sound. |
| Event URL | `apps/web/src/lib/event-url.ts` | Builds the public Event URL for QR codes and links. |

## Backend — Booth Server (`apps/server`)

| Module | Path | Responsibility |
|---|---|---|
| Process entry | `apps/server/src/index.ts` | Loads env, builds the app, and listens. |
| App assembly | `apps/server/src/app.ts` | Fastify setup, route registration, static serving, JSON parsing, and error handling. |
| Env loader | `apps/server/src/load-env.ts` | Loads `.env` without overriding real environment variables. |
| Request Event resolver | `apps/server/src/lib/request-event.ts` | Resolves the visitor's active Event from the `pb_event` cookie and default Event. |
| JSON file helper | `apps/server/src/lib/json-file.ts` | Atomic read/write helpers for JSON state files. |
| Auth | `apps/server/src/modules/auth.ts` | Admin-code hashing/verification and admin route guard. |
| Event config | `apps/server/src/modules/config.ts` | Per-Event configuration store, defaults, and validation. |
| Events | `apps/server/src/modules/events.ts` | Event registry, default Event, server hostname, camera state, and admin-code state. |
| Catalog | `apps/server/src/modules/catalog.ts` | Lists Backdrops, sticker packs, Theme packs, and Photo templates from content folders. |
| Photos | `apps/server/src/modules/photos.ts` | Per-Event photo storage, dedupe, listing, upload, and deletion. |
| Email queue | `apps/server/src/modules/email-queue.ts` | Durable per-Event email queue, retry state, and delivery records. |
| SMTP | `apps/server/src/modules/smtp.ts` | SMTP transport and message building/sending. |
| Immich | `apps/server/src/modules/immich.ts` | Immich API client, per-Event album resolution, and photo upload. |
| Event runtime | `apps/server/src/modules/runtime.ts` | Per-Event service cache binding config, photos, email queue, Immich, and SMTP. |
| Public routes | `apps/server/src/routes/public.ts` | Guest-facing endpoints: config, Event info, catalogs, photos, email, and Immich upload. |
| Event routes | `apps/server/src/routes/events.ts` | Active-Event selection/switching and Event metadata endpoints. |
| Admin routes | `apps/server/src/routes/admin.ts` | Admin-only endpoints for config, Events, photos, email queue, and Immich export. |
| Static routes | `apps/server/src/routes/static.ts` | Serves the built Booth Web App and content assets. |

## Content and data

| Path | What it is |
|---|---|
| `data/` | Runtime state: `state.json`, `events/<id>/config.json`, `events/<id>/photos/`, `events/<id>/email-queue.json`. Gitignored. |
| `backgrounds/` | Legacy flat Backdrop images (used only when no Theme packs are present). |
| `stickers/` | Independent sticker packs, one folder per pack id. |
| `themes/` | Theme packs: `backdrops/`, `frames/`, and Photo template JSON in `collages/`. |
| `packages/shared/src/index.ts` | Shared contract types (`AppConfig`, `PublicConfig`, `EventInfo`, `ServerInfo`, etc.). |
