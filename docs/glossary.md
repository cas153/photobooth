# Glossary

These terms are used consistently across the README, requirements, and module docs.

## Product and people

- **BoothStack** — the product name (capital S). The GitHub repository slug remains `photobooth`.
- **Host** — the person who sets up the Booth Server, creates Events, and configures the admin page. The primary reader of this project.
- **Guest** — a person at the party who uses the Booth Web App to take and save a photo.
- **Visitor** — the guest-facing runtime identity used for per-visitor state (for example, the active Event cookie). Prefer “Visitor” over “Event Visitor”.
- **Event** — one photobooth occasion/configuration (for example, a wedding or birthday party). An Event owns its appearance, guest features, Photo Templates, sticker packs, photo library, and export settings.
- **Active Event** — the Event a particular Visitor is currently using. It is visitor state (cookie-scoped), not server-wide.
- **Photo** — a finished image saved by a guest, including the flattened Camera Effects, Cutout/Backdrop, stickers, and Photo template frame.
- **Admin page** — the host-facing page in the Booth Web App for choosing an Event and editing Event/global settings.

## Modules

- **Booth Web App** (`apps/web`) — the browser app used by guests and hosts. Avoid calling it a PWA.
- **Booth Server** (`apps/server`) — the Fastify server that serves the built app, stores state/photos, and runs email/Immich/admin features.
- **Shared contracts** (`packages/shared`) — the single owner of TypeScript contract shapes (`AppConfig`, `PublicConfig`, `EventInfo`, `ServerInfo`, etc.). Apps send change requests rather than editing contract types locally.
- **Booth Web App shell** — `apps/web/src/App.tsx`, the stage controller and composition root for the browser app.
- **Stage editor** — `apps/web/src/components/StageEditor.tsx`, the admin live-preview controls for Stage tuning.

## Camera scene

- **Stage** — the configured camera scene: Backdrop, Cutout method, brightness/edge tuning, and Camera Effect defaults.
- **Backdrop** — an image placed behind the subject in the camera scene. Theme packs and the product use Backdrop (`themes/<pack>/backdrops/`, `PhotoTemplateBackdrop`); legacy code names remain for the flat `backgrounds/` fallback and `BackgroundItem`/`/api/backgrounds` API.
- **Backdrop replacement** — replacing the camera scene behind the subject with a Backdrop image.
- **Background** — the web UI or Attract screen background. Do not use “background” for the camera scene; use Backdrop there.
- **Cutout** — the subject-isolation step used for Backdrop replacement. Two methods: **AI cutout** (MediaPipe selfie segmenter) and **chroma key**.
- **Camera Effects** — the 10 Instagram-style color grades guests can apply to the camera snapshot. They apply only to the camera snapshot, not to the replaced Backdrop or Photo template frames. (Avoid “filter presets” as a product term.)
- **Look** — legacy/internal shorthand for the Stage brightness/chroma/AI-edge settings. Prefer Stage in user-facing docs.

## Guest flow and photos

- **Guest stages** — **Attract → Photo template → Camera/Countdown → Editor → Save**.
- **Attract** — the themed title screen with “tap to start” and the Open On Your Phone QR code.
- **Photo template** — a template that defines photo slots and foreground frame overlays (`themes/<pack>/photo-templates/`, `PhotoTemplate`). A single photo or a multi-photo collage is a feature of the Photo template, not a separate product concept.
- **Collage** — a multi-photo Photo template feature. Avoid “Collage template” as a top-level product term.
- **Sticker** — a draggable image placed in the Editor and baked into the saved Photo.
- **Sticker pack** — a folder of stickers under `stickers/<pack-id>/` that the host can enable for an Event. Sticker packs are independent of Theme packs.
- **Theme pack** — a JSON-driven visual theme/Photo template pack. See [`theme-packs.md`](theme-packs.md).
- **Open On Your Phone** — the Attract screen QR dialog that opens the Event URL on a phone.

## Settings ownership

- **Device / booth settings** — camera device selection and mirroring. These belong to the camera scene/device, not an individual Event. In the current beta, camera state is stored booth-globally in `data/state.json`.
- **Server settings** — hostname, SMTP transport and credentials, Immich connection/API key, admin access/authentication, storage, and TLS. Secrets live in `.env`.
- **Event settings** — title, theme, Stage, guest features, Photo Templates, sticker packs, Immich enabled + `albumId`, SMTP enabled + message template.

## Integrations and storage

- **Immich album** — the Immich album associated with an Event via `albumId`. Each Event can have its own album.
- **Email queue** — the durable per-Event queue of email delivery requests, retried by the Booth Server.
- **Demo mode** — the local synthetic camera (`?demo=1` / `?demo=green`) that runs the guest pipeline without real camera hardware. The headless demo tries the real browser camera first and falls back to this synthetic camera if permission is denied or no camera is available.
- **Headless demo** — the bundled example Event that runs the guest experience and a read-only admin preview with no Booth Server (`?demo=event`, or `npm run build:demo` for the static GitHub Pages build). Server-backed storage, sharing, and admin writes are disabled.
- **Serverless mode** — running the Booth Web App on a device without a Booth Server. The bundled headless demo is the current serverless example Event; broader serverless use is on the [`wishlist.md`](wishlist.md).
