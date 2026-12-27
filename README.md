# 📸 Photobooth

A self-serve photobooth for home parties. Runs on any touch-screen tablet
(iPad or Android) as an installable **PWA**, talks to a small **Node/Fastify**
backend, and deploys with **Docker**.

Guests tap → pose → 3-second countdown (two beeps + shutter) → decorate with
stickers, filters, and background replacement → save, email, or delete.
Admins configure everything from a code-protected admin page.

```
┌────────────────────────────────────────────────────────────┐
│  Tablet (kiosk)                                            │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  PWA (React + Vite + Konva)                          │  │
│  │  attract → camera → countdown → editor → save/email  │  │
│  │  getUserMedia: front cam / USB webcam / Sony UVC     │  │
│  │  chroma key + MediaPipe AI segmentation (on-device)  │  │
│  └───────────────┬──────────────────────────────────────┘  │
└──────────────────┼─────────────────────────────────────────┘
                   │ HTTP (LAN)
┌──────────────────▼─────────────────────────────────────────┐
│  Node 24 + Fastify server (Docker)                         │
│  · config.json (admin settings)   · photos/ store          │
│  · email-queue.json (durable)     · SMTP sender (nodemailer)│
│  · Immich export (POST /api/assets + album add)            │
└────────────────────────────────────────────────────────────┘
```

## Quick start (development)

```bash
npm install
npm run dev          # server on :8080 + Vite dev server on :5173
# open http://localhost:5173/?demo=1   (demo camera, no hardware needed)
```

No camera handy? `?demo=1` synthesizes an animated scene; `?demo=green`
renders it on a chroma-green backdrop so you can test background replacement.

## Quick start (Docker)

```bash
docker compose up -d          # builds and serves on http://localhost:8080
```

State lives in the `./data` volume (config, photos, email queue);
`./backgrounds` and `./stickers` are bind-mounted so you can swap party
content without rebuilding.

Optional env (see `docker-compose.yml`):

| Var | Purpose |
|---|---|
| `ADMIN_CODE` | Seed admin code on first boot (default `0000`, changeable in the UI) |
| `IMMICH_BASE_URL`, `IMMICH_API_KEY`, `IMMICH_ALBUM_ID` | Post-event photo export to Immich |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Guest email delivery (without it, emails queue for later) |

Secrets (Immich API key, SMTP password) come from env only — never from
`data/config.json`.

## The guest flow

1. **Attract** — themed title screen; tap anywhere to start.
2. **Camera** — live preview, camera picker (if several), background picker.
3. **Countdown** — 3… 2… 1 with two beeps, then a shutter sound + flash.
4. **Editor** — stickers (drag / pinch-scale / two-finger rotate; red ✕
   deletes), 8 artistic filters, and background re-pick. Brightness and
   chroma key are **not** guest controls — the host tunes them up front in
   the admin *Look* editor (below). *Skip / Save →* when done.
5. **Save** — the photo is stored on the server; optionally enter an email
   (durable queue — delivered immediately if SMTP is configured, otherwise
   sent later from the admin page), download a copy, or delete it.

## Admin (⚙ bottom-right of the attract screen, or `/#/admin`)

Default code **`0000`** — change it under *Admin code*. Configure:

- **Event & appearance** — title, primary/accent colors, menu background
  (color, gradient, or any image from `backgrounds/`).
- **Guest behaviors** — toggles for filters, stickers, background changing;
  default background + mode; countdown length.
- **Look (visual editor)** — foreground brightness and chroma key
  (color / tolerance / edge softness) tuned against a **live preview** of the
  real guest pipeline; applies to every photo. Guests keep filter choice.
- **Camera** — source device, mirror, default color filter.
- **Immich export** — base URL, album id, connection test, "Export all now".
- **Email delivery** — from/subject, queue view, flush/retry.
- **Photo library** — browse and delete stored photos.

## Content

Drop files into these folders — the server discovers them at request time:

```
backgrounds/            any .png/.jpg/.webp/.svg  → background options
stickers/<pack>/*.png   subfolder = sticker pack  → sticker tray tabs
```

Sample content is generated procedurally by `scripts/generate-assets.py`
(`npm run assets`; needs Pillow). Replace with your own party art anytime.

## Cameras

- **Tablet front/back camera** — works out of the box.
- **USB webcams (UVC)** — plug in; they appear in the camera picker.
- **Sony A7C II / ZV-1 / ZV-1 II** — set the camera to **USB Streaming**
  mode; it enumerates as a standard UVC webcam (4K30 on the A7C II).
- **Sony A7R III** — has *no* UVC mode. Use it via a host running Sony's
  Imaging Edge Webcam, or via the planned gphoto2/PTP bridge (contract-ready,
  see `docs/adr/0002-camera-sources.md`).

### ⚠️ Serving over the LAN (the #1 kiosk gotcha)

Browsers only allow camera access in a **secure context**: `https://…` or
`http://localhost`. On the party LAN, `http://192.168.x.x:8080` will have
`getUserMedia` blocked on iPadOS/Android. Options:

1. **Run the booth on the tablet itself against localhost** — e.g. open
   `http://localhost:8080` on a tablet tethered to the booth machine.
2. **Self-signed cert + trusted profile** on the tablets (mkcert is the easy
   path), served behind the Docker container via a tiny TLS proxy.
3. **Tailscale Serve / a reverse proxy with a real cert** for a trusted HTTPS
   origin on the LAN.

The app detects camera failures and shows guidance instead of a black screen.

## Architecture & docs

- `docs/adr/0001-tech-stack.md` — why PWA + React/Konva + Fastify
- `docs/adr/0002-camera-sources.md` — UVC-first strategy, Sony support matrix
- `docs/adr/0003-background-replacement.md` — chroma key vs MediaPipe AI
- `docs/adr/0004-immich-and-email.md` — Immich API upload + durable queue

Layout: `apps/web` (PWA), `apps/server` (API + storage), `packages/shared`
(frozen contract types), `scripts/` (asset generation).

## Development

```bash
npm run dev          # both apps, watch mode
npm test             # 52 unit/integration tests (vitest)
npm run typecheck    # tsc across all workspaces
npm run build        # production bundles
npm run start        # run built server (serves apps/web/dist)
```

Tests cover: config store + admin auth, photo store dedupe, email queue
durability, Immich client (mocked fetch: upload/album/duplicate/failure
paths), chroma-key pixel math, filter/brightness/composite math, and the
full HTTP API via `fastify.inject`.

## Known MVP limitations (roadmap)

- AI segmentation loads its model from CDN on first use; vendor the WASM +
  model into the bundle for fully-offline events (see ADR 0003).
- No PTP/tethered capture (gphoto2 bridge) — A7R III needs the workarounds
  above (ADR 0002).
- Single-booth, single-event: no multi-event history or retention policies yet.
- Email images are attached at full resolution; thumbnails would be friendlier
  on mobile data.