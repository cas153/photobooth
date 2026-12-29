# 📸 Photobooth

A self-serve photobooth for home parties. Runs on any touch-screen tablet
(iPad or Android) as an installable **PWA**, talks to a small **Node/Fastify**
backend, and deploys with **Docker**.

Guests tap → pose → configurable countdown (one beep per number + shutter) → decorate with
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

## Configuration & secrets (`.env`)

All secrets and machine-specific settings live in a single **`.env`** file at
the repo root — gitignored, so it can never be pushed to GitHub:

```bash
cp .env.example .env   # then fill in your values
```

The server loads `.env` automatically at startup (Node built-in — no dotenv
package). Use it locally with `npm start` / `npm run dev`; with Docker,
`docker-compose.yml` reads the same file via `env_file`, so nothing secret is
ever baked into the image.

| Var | Purpose |
|---|---|
| `IMMICH_API_KEY` | Immich API key — **secret, env only**, never stored in config |
| `IMMICH_BASE_URL` / `IMMICH_ENABLED` | Immich connection; non-empty values override the admin page. Album ID is set per event in the admin page |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Guest email delivery — **secrets, env only**; without a host, emails queue for later |
| `PORT` | Server port (default `8080`) |
| `ADMIN_CODE` | Seed admin code on first boot only (default `0000`; change it in the admin page) |

Precedence: variables already exported in the shell (or Docker `environment:`)
win over `.env`; empty values keep defaults. Non-secret settings (title,
theme, toggles, email templates) live in `data/config.json` — also gitignored.

## The guest flow

1. **Attract** — themed title screen; tap anywhere to start.
2. **Camera** — live preview (source device chosen by the host in the admin
   page; guests never pick cameras), background picker.
3. **Countdown** — 3… 2… 1 with a beep on each number, then a shutter sound + flash.
4. **Editor** — stickers (drag / pinch-scale / two-finger rotate; red ✕
   deletes), 10 Instagram-style filters (Clarendon, Gingham, Moon, Lark,
   Reyes, Juno, Slumber, Crema, Ludwig, Aden) applied only to the camera
   snapshot, and background re-pick. Brightness and chroma key are **not**
   guest controls — the host tunes them up front in the admin *Look* editor
   (below). *Continue →* when done.
5. **Save** — the photo is stored on the server; optionally enter an email
   (durable queue — delivered immediately if SMTP is configured, otherwise
   sent later from the admin page) or download a copy. **Next Guest** is the
   primary action; **↺ Try again** clears the stored copy and returns to the
   camera. Guest copy stays on the happy path — no "Skip"/"Delete" wording
   (the delete feature lives inside Try again; admins still manage photos
   from the library).

## Admin (⚙ bottom-right of the attract screen, or `/#/admin`)

Default code **`0000`** — change it under *Global settings → Admin access*.
Settings are grouped into three menu rows:

1. **Choose event** — pick the active event or open **Manage** to switch,
   create, delete, or copy event links.
2. **Edit Event** — tabs for **Attract Screen** (attract preview, active
   background preview, title, button/text/highlight colors, menu background),
   **Guest Features** (filters, stickers, background changing, auto-snap,
   default background, snapshot countdown, background replacement),
   **Photo Templates** (photo collages and active sticker packs), **View
   Photos** (photo library browse/delete), and **Export Settings** (Immich
   export and email delivery).
3. **Global settings** — tabs for **Camera** (camera source, mirror, default
   color filter, and the **Look visual editor**: foreground brightness and
   chroma key tuned against a live preview of the real camera feed; applies
   to every photo), **Server** (server hostname for event links and QR
   codes), and **Admin access** (change the admin code).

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
- **USB webcams (UVC)** — plug in; pick them under *Camera config → Camera
  source* (guests never choose devices).
- **Sony A7C II / ZV-1 / ZV-1 II** — set the camera to **USB Streaming**
  mode; it enumerates as a standard UVC webcam (4K30 on the A7C II).
- **Sony A7R III** — has *no* UVC mode. Use it via a host running Sony's
  Imaging Edge Webcam, or via the planned gphoto2/PTP bridge (contract-ready,
  see `docs/adr/0002-camera-sources.md`).

### AI cutout (MediaPipe segmentation)

Background replacement has two tiers:

- **Chroma key** — keys out a solid backdrop color. Instant, works offline,
  best with a real green screen.
- **AI cutout** — Google MediaPipe's Selfie Segmenter runs on-device (GPU
  delegate) and cuts the person out of *any* backdrop. No green screen needed.

**How to enable:** Admin → *Camera config* → *Background replacement* → turn
on **AI cutout segmentation**. There is no model to install or copy: on first
use the booth automatically downloads the WASM runtime (jsDelivr CDN) and
`selfie_segmenter.tflite` (Google's model CDN) — the device just needs
internet that first time. Guests who may change backgrounds then get a
"✨ AI cutout" chip, and *Default cutout method* decides which tier a session
starts with. If the download ever fails (offline kiosk, blocked CDN) the
booth falls back to chroma key automatically — photos never fail.

**Offline kiosks:** host the WASM files and the model yourself, then point
`apps/web/src/lib/segmenter.ts` (`WASM_BASE`, `MODEL_URL`) at your copies.

**Browser note:** Firefox can't read back GPU masks — its WebGL rejects the
RED/FLOAT `readPixels` combination MediaPipe uses (upstream bug
[google-ai-edge/mediapipe#5879](https://github.com/google-ai-edge/mediapipe/issues/5879),
still open). The booth therefore uses the **CPU delegate** on Firefox
(desktop + iOS): slower, but reliable. Other browsers use the GPU delegate
and automatically retry on CPU if it's unavailable.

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

Agent bug-fix requests are queued asynchronously in `BUG_QUEUE.md`; see
`AGENTS.md` for the queue workflow and verification rules.

## Known MVP limitations (roadmap)

- AI segmentation loads its model from CDN on first use; vendor the WASM +
  model into the bundle for fully-offline events (see ADR 0003).
- No PTP/tethered capture (gphoto2 bridge) — A7R III needs the workarounds
  above (ADR 0002).
- Single-booth, single-event: no multi-event history or retention policies yet.
- Email images are attached at full resolution; thumbnails would be friendlier
  on mobile data.

## License

This project is licensed under the **GNU General Public License v3.0 only**
(GPL-3.0-only). See [`LICENSE`](LICENSE) for the full license text.

Copyright (C) 2026 Photobooth contributors.