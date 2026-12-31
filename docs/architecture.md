# Architecture

BoothStack has two runtime parts and one shared contracts package:

- **Booth Web App** (`apps/web`) — the browser app used by guests and hosts.
- **Booth Server** (`apps/server`) — the Fastify API that serves the built app, stores photos and configuration, and runs sharing/admin features.
- **Shared contracts** (`packages/shared`) — TypeScript types for configuration and API payloads, owned by `packages/shared`.

## Diagram

```mermaid
flowchart LR
  subgraph Device["Tablet / browser"]
    Web["Booth Web App<br/>React + Vite + Konva"]
    Camera["Camera<br/>getUserMedia / UVC"]
    Pipeline["Canvas pipeline<br/>Camera Effects · cutout · Backdrop · stickers · Photo template"]
    Admin["Admin page<br/>(same app, hash route)"]
    Web --> Camera
    Web --> Pipeline
    Admin --> Web
  end

  subgraph Server["Booth Server (Docker)"]
    API["Fastify API"]
    Data["data/<br/>state.json · events/&lt;id&gt;/config.json<br/>photos/ · email-queue.json"]
    Content["themes/&lt;pack&gt;/backdrops · frames · photo-templates<br/>stickers/&lt;pack&gt;/ · backgrounds/ (legacy)"]
    API --> Data
    API --> Content
  end

  Web -- "GET/POST /api/* (LAN)" --> API
  API -- "SMTP" --> Mail["Mail server"]
  API -- "Immich API" --> Immich["Immich"]
```

## Runtime boundary

The **Booth Web App** owns everything that happens in the browser: camera capture, the countdown, the live preview, chroma key/AI cutout, Camera Effects, sticker placement, and Photo template composition. The **Booth Server** owns persistence and server-side integrations: configuration, Event selection, photo storage, the email queue, Immich export, and admin endpoints.

The client talks to `/api/*` for:

- `/api/config` — public Event configuration for the active Event
- `/api/event` — active Event info, switching Events, and Event URLs
- `/api/backgrounds`, `/api/stickers`, `/api/themes`, `/api/photo-templates` (legacy `/api/collages` alias) — content catalogs
- `/api/photos`, `/api/photos/:id/email`, `/api/photos/:id/immich` — saving and sharing photos
- `/api/admin/*` — host-only configuration, photo library, email queue, and Event management

`packages/shared` is the single writer of contract shapes. Apps send change requests rather than editing contract types locally.

The client API facade (`apps/web/src/lib/api.ts`) selects either the real Booth Server API or the bundled headless demo API and exposes `api.capabilities` (`server`, `storage`, `sharing`, `adminWrites`). Components use those flags to hide or disable server-backed features cleanly; the demo never fetches `/api/*`.

## Event model

- `data/state.json` stores booth-global state: the default Event id, the admin code hash, the server hostname, and camera configuration.
- `data/events/<eventId>/config.json` stores the Event's configuration.
- `data/events/<eventId>/photos/` stores that Event's photos.
- `data/events/<eventId>/email-queue.json` stores that Event's durable email queue.

The active Event is **visitor state**, not server-wide. A visitor's Event is selected via the `pb_event` cookie; `state.json`'s default Event is the fallback. The host can switch Events in the admin page without moving other visitors. Today the admin page uses a shared admin code; per-admin accounts are on the [Wishlist](wishlist.md).

## Guest flow

1. **Attract** — themed title screen with “tap to start” and the Open On Your Phone QR code.
2. **Photo template** — pick a template (single photo or multi-photo collage).
3. **Camera + countdown** — live preview, optional Backdrop picker, configurable countdown, shutter.
4. **Editor** — Camera Effects, stickers, Backdrop changes, retake/done.
5. **Save** — upload the finished photo (when a Booth Server is present), download, email, or continue with the next guest. The headless demo skips upload/email and keeps local download.

## Image pipeline

Image processing runs in the browser. The server stores the final flattened photo; it does not run image filters or segmentation.

- **Camera Effects** are Instagram-style color grades applied to the camera snapshot only. They do not tint the replaced Backdrop or Photo template frame.
- **Cutout** is either chroma key or the MediaPipe selfie segmenter (AI). AI cutout loads its model from a CDN on first use and falls back to chroma key if the model cannot load.
- **Photo templates** composite one or more snapshots into a template's slots and draw foreground frame overlays.
- **Stickers** are placed in the editor and baked into the flattened image on save.

## Demo mode

The local synthetic demo camera is available with `?demo=1` (and `?demo=green` for a chroma-green test scene). It runs the same guest pipeline without a real camera.

The **headless demo** runs a bundled example Event with no Booth Server:

- `?demo=event` (or `?headless=1`) in the dev server, or `npm run build:demo` for the static build.
- `apps/web/src/lib/api/demo.ts` serves the demo config, catalogs, and assets from `apps/web/public/demo/`, including a bundled copy of the Party theme (`themes/party/`: Backdrops, frames, Photo templates) and Party sticker pack (`stickers/party/`).
- `openCamera()` tries the real browser camera first via `getUserMedia`; if permission is denied, no camera exists, or the context is insecure, it falls back to the synthetic demo camera. The synthetic fallback renders on a chroma-green backdrop, so the example Event's Backdrop replacement works out of the box. `?demo=1` / `?demo=green` still force synthetic mode.
- `api.capabilities` disables storage, sharing, and admin writes: the Save screen keeps local download, the Attract screen hides the QR button, and the admin page is read-only.
- The static build uses relative asset paths so it can be served from a GitHub Pages project subpath. `.github/workflows/demo-pages.yml` deploys it to <https://cas153.github.io/photobooth/> when the repository's Pages source is GitHub Actions.

## Decisions

Architecture decisions are recorded as ADRs:

- [0001 — Tech stack](adr/0001-tech-stack.md)
- [0002 — Camera sources](adr/0002-camera-sources.md)
- [0003 — Background replacement](adr/0003-background-replacement.md)
- [0004 — Immich and email](adr/0004-immich-and-email.md)
