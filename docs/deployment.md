# Deployment

BoothStack is designed to run on a host on your local network (a laptop, mini PC, NAS, or home server) and be opened from a tablet on the same network. Docker is the recommended path.

## Docker (recommended)

The published image is available from GitHub Container Registry:

```bash
docker pull ghcr.io/cas153/photobooth:latest
cp .env.example .env   # optional: add Immich / SMTP secrets
docker compose up -d
```

Open `http://localhost:8080` on the host, or `http://<host-ip>:8080` from another device. `docker-compose.yml` uses `ghcr.io/cas153/photobooth:latest`; run `docker compose pull && docker compose up -d` to update to the latest published image.

The compose file mounts:

- `./data` → `/app/data` — runtime state (gitignored)
- `./backgrounds` → `/app/backgrounds` — legacy flat Backdrop images
- `./stickers` → `/app/stickers` — independent sticker packs
- `./themes` → `/app/themes` — Theme packs (Backdrops, frames, Photo templates)

The image includes the sample `stickers/` and `themes/` content. The mounts let you customize content without rebuilding the image; Theme pack Backdrops take precedence over the legacy flat `backgrounds/` fallback. To build the image locally instead of pulling, run `docker build -t ghcr.io/cas153/photobooth:latest .` before `docker compose up -d`.

The image is built and pushed by `.github/workflows/docker.yml` on pushes to `main` (tag `latest`), `v*` tags (tag name), and pull requests (build-only, no push). The workflow publishes a multi-arch manifest for `linux/amd64` and `linux/arm64`. If the GHCR package is private, authenticate with `docker login ghcr.io` or make the package public in the repository/package settings.

## Local (without Docker)

Requires Node.js ≥ 22.

```bash
npm install
npm run build
npm start          # http://localhost:8080
```

For development with hot reload:

```bash
npm run dev        # server + web dev server
```

See [Development](development.md) for tests and scripts.

## Headless demo (GitHub Pages)

The headless demo is a static build of the Booth Web App with a bundled example Event; it needs no Booth Server. Live demo: <https://cas153.github.io/photobooth/>.

Build and preview locally:

```bash
npm run build:demo
npm run preview -w apps/web
```

The build uses `--mode demo` and relative asset paths, so `apps/web/dist` is served from the project subpath `https://cas153.github.io/photobooth/`. The workflow at `.github/workflows/demo-pages.yml` builds and deploys it on pushes to `main`. The repository's Pages source must be **GitHub Actions** (**Settings → Pages → Build and deployment → Source: GitHub Actions**); a branch/Jekyll source serves the README instead and makes `actions/configure-pages` fail. Switching the source replaces the Jekyll-rendered README site with the demo.

In the demo, the guest flow uses bundled data and assets. The demo tries the real browser camera first and falls back to the synthetic demo camera if permission is denied or no camera is available; `?demo=1` / `?demo=green` force the synthetic camera. Server-backed features — photo storage, email delivery, Immich export, event links/QR codes, and admin writes — are disabled and explained in the UI; deploy with Docker for those.

## Environment variables

Copy `.env.example` to `.env` and fill in only what you need. `.env` is gitignored. Shell/Docker environment variables take precedence over `.env`.

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port (default `8080`). |
| `DATA_DIR` | Runtime state directory (default `<repo>/data`). |
| `BACKGROUNDS_DIR` | Backdrop image directory (default `<repo>/backgrounds`). |
| `STICKERS_DIR` | Sticker pack directory (default `<repo>/stickers`). |
| `THEMES_DIR` | Theme pack directory (default `<repo>/themes`). |
| `WEB_DIST` | Built Booth Web App directory (default `<repo>/apps/web/dist`). |
| `ADMIN_CODE` | Admin page code. Change it from the default. |
| `IMMICH_API_KEY` | Immich API key. Leave unset if you do not use Immich. |
| `IMMICH_BASE_URL` | Immich base URL override; otherwise configure it in the admin page. |
| `IMMICH_ENABLED` | Optional env-level Immich enable flag; otherwise configure per Event in the admin page. |
| `SMTP_HOST` | SMTP server hostname. |
| `SMTP_PORT` | SMTP port (default `587`). |
| `SMTP_USER` | SMTP username. |
| `SMTP_PASS` | SMTP password. |
| `SMTP_FROM` | Sender address for email delivery. |

Secrets belong in `.env` (or Docker secrets), never in `data/` config files or git.

## Camera access requires HTTPS (or localhost)

Browsers only expose `getUserMedia` in a **secure context**. On the host, `http://localhost:8080` is secure. From a tablet on the LAN, `http://192.168.x.x:8080` is **not** secure and the camera will not open.

To use a tablet on your network, put the Booth Server behind a TLS reverse proxy (Caddy, nginx, Traefik) with a trusted certificate, then open the HTTPS URL. Set **Admin → Server → Hostname** to that public HTTPS URL so Event links and the Open On Your Phone QR code point at the right origin.

Example Caddyfile (Caddy running on the host, Booth Server on `localhost:8080`):

```caddyfile
booth.example.lan {
  tls internal
  reverse_proxy localhost:8080
}
```

`tls internal` uses Caddy’s local CA; install/trust that CA on the tablet, or use a certificate from your LAN DNS/ACME setup.

## Events and links

- The admin page can create, switch, and delete Events.
- The active Event is visitor state (cookie-scoped); the default Event in `data/state.json` is the fallback.
- Set the server hostname in **Admin → Server** before showing QR codes or sharing Event links.
- Each Event has its own config, photos, email queue, and optional Immich `albumId`.

## Immich

1. Set `IMMICH_API_KEY` in `.env` (and optionally `IMMICH_BASE_URL`).
2. In the admin page, open the Event → **Export** tab.
3. Enable Immich and set the Event's `albumId`.
4. Save/export photos from the admin page or the Save screen (when enabled).

## Email (SMTP)

1. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `.env`.
2. In the admin page, open the Event → **Export** tab.
3. Enable email and adjust the message template if needed.

If SMTP is not configured, email requests queue locally under `data/events/<id>/email-queue.json` and are not delivered.

## Backups and upgrades

- Back up `data/` and your content folders (`backgrounds/`, `stickers/`, `themes/`).
- Pull the latest image and restart (`docker compose pull && docker compose up -d`); the `data/` volume persists across upgrades.
- Health check: `GET /api/health` (the Docker image checks it every 30 seconds).

## Reverse proxy notes

Proxy both the app and its API on the same origin:

- `/` — built Booth Web App
- `/api/*` — Booth Server API
- `/themes/*`, `/backgrounds/*`, `/stickers/*` — content assets

No WebSocket support is required.
