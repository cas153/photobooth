# Modules

This file lists the frontend and backend modules separately and names each module's boundary. **Keep it current:** when you add, remove, or rename a module, or change an exported interface, API route, config shape, or storage path, update this file and [`glossary.md`](glossary.md) in the same change. The goal is to prevent messy interfaces and code smells.

## Frontend — Booth Web App (`apps/web`)

| Module | Path | Responsibility |
|---|---|---|
| Booth Web App shell | `apps/web/src/App.tsx` | Loads public config, owns guest stage state (`attract`, `template`, `camera`, `editor`, `save`), idle reset, admin hash route, and Photo template orchestration. Exports `GuestStage` and `BoothState`. |
| Attract screen | `apps/web/src/components/AttractScreen.tsx` | Themed title screen, “tap to start”, admin entry, and Open On Your Phone QR dialog (hidden when the Booth Server capability is absent). |
| Photo template picker | `apps/web/src/components/TemplateScreen.tsx` | Lists the Event's active Photo templates; falls back to the single-photo flow when no templates are active. |
| Camera screen | `apps/web/src/components/CameraScreen.tsx` | Live preview, Backdrop picker, configurable countdown, shutter, and capture → editor. |
| Editor screen | `apps/web/src/components/EditorScreen.tsx` | Konva sticker editor, Camera Effects chips, Backdrop changes, retake/done. |
| Save screen | `apps/web/src/components/SaveScreen.tsx` | Uploads the finished photo, offers email delivery, local download, retry, and next guest. In the headless demo it skips upload/email and keeps local download. |
| Admin screen | `apps/web/src/components/AdminScreen.tsx` | Host admin UI: choose Event, edit Event tabs (Attract, Guest, Templates, Photos, Export), global settings (Camera, Server, Admin). Read-only in the headless demo (banner, disabled mutation fieldsets). |
| Stage editor | `apps/web/src/components/StageEditor.tsx` | Live preview controls for Stage brightness, chroma key, and AI Cutout edge tuning. |
| Phone QR dialog | `apps/web/src/components/PhoneQrDialog.tsx` | Shows the Event URL as a QR code for opening the Event on a phone. |
| Photo template preview | `apps/web/src/components/PhotoTemplatePreview.tsx` | Renders a Photo template's Backdrop, slots, and frame overlays in the admin/template UI. |
| Attract preview | `apps/web/src/components/AttractPreview.tsx` | Admin preview of the Attract screen. |
| Active Backdrop preview | `apps/web/src/components/ActiveBackdropPreview.tsx` | Admin preview of the active Backdrop. |
| API client | `apps/web/src/lib/api.ts`, `apps/web/src/lib/api/*` | Typed client for guest and admin `/api/*` endpoints. `api.ts` selects the real or demo implementation and exposes `api.capabilities`. |
| API capabilities | `apps/web/src/lib/api/types.ts` | `ApiCapabilities` flags (`server`, `storage`, `sharing`, `adminWrites`) used to degrade server-backed features. |
| Demo API / data | `apps/web/src/lib/api/demo.ts` | Bundled example Event config, Theme pack, Photo templates, sticker packs, and serverless API stubs. |
| Demo mode detection | `apps/web/src/lib/demo-mode.ts` | Detects the headless demo via `--mode demo`, `?demo=event`, or `?headless=1`. |
| Demo assets | `apps/web/public/demo/` | Bundled Party theme (Backdrops, frames, Photo templates) and Party sticker pack for the headless demo. |
| Camera library | `apps/web/src/lib/camera.ts` | `getUserMedia`, device enumeration, frame capture, and headless-demo auto camera with synthetic fallback. |
| Camera Effects pipeline | `apps/web/src/lib/pipeline.ts` | `CameraEffectId`, `CAMERA_EFFECTS` (10 Camera Effects + None), effect math, and foreground application. |
| Image processing | `apps/web/src/lib/process.ts` | Composite rendering, masks, Backdrop replacement, and cached image loading. |
| Chroma key | `apps/web/src/lib/chroma.ts` | Chroma-key pixel math used by the Cutout path. |
| AI cutout | `apps/web/src/lib/segmenter.ts` | MediaPipe selfie segmentation loader and fallback handling. |
| Photo templates | `apps/web/src/lib/photo-template.ts` | Photo template composition, slot math, and active-template resolution. |
| Backdrop selection | `apps/web/src/lib/backdrop.ts` | Single source of truth for Backdrop/Cutout selection rules. |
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
| Event config | `apps/server/src/modules/config.ts` | Per-Event configuration store, defaults, validation, and legacy config key migration. |
| Events | `apps/server/src/modules/events.ts` | Event registry, default Event, server hostname, camera state, and admin-code state. |
| Catalog | `apps/server/src/modules/catalog.ts` | Lists Backdrops, sticker packs, Theme packs, and Photo templates from content folders. |
| Photos | `apps/server/src/modules/photos.ts` | Per-Event photo storage, dedupe, listing, upload, and deletion. |
| Email queue | `apps/server/src/modules/email-queue.ts` | Durable per-Event email queue, retry state, and delivery records. |
| SMTP | `apps/server/src/modules/smtp.ts` | SMTP transport and message building/sending. |
| Immich | `apps/server/src/modules/immich.ts` | Immich API client, per-Event album resolution, and photo upload. |
| Event runtime | `apps/server/src/modules/runtime.ts` | Per-Event service cache binding config, photos, email queue, Immich, and SMTP. |
| Public routes | `apps/server/src/routes/public.ts` | Guest-facing endpoints: config, Event info, catalogs (`/api/backgrounds`, `/api/photo-templates` with legacy `/api/collages` alias, `/api/themes`, `/api/stickers`), photos, email, and Immich upload. |
| Event routes | `apps/server/src/routes/events.ts` | Active-Event selection/switching and Event metadata endpoints. |
| Admin routes | `apps/server/src/routes/admin.ts` | Admin-only endpoints for config, Events, photos, email queue, and Immich export. |
| Static routes | `apps/server/src/routes/static.ts` | Serves the built Booth Web App and content assets. |

## Content and data

| Path | What it is |
|---|---|
| `data/` | Runtime state: `state.json`, `events/<id>/config.json`, `events/<id>/photos/`, `events/<id>/email-queue.json`. Gitignored. |
| `backgrounds/` | Legacy flat Backdrop images (used only when no Theme packs are present). |
| `stickers/` | Independent sticker packs, one folder per pack id. |
| `themes/` | Theme packs: `backdrops/`, `frames/`, and Photo template JSON in `photo-templates/` (manifest key `photoTemplates`; legacy `collages` still read). |
| `packages/shared/src/index.ts` | Shared contract types (`AppConfig`, `PublicConfig`, `EventInfo`, `ServerInfo`, etc.). |
