# BoothStack

**Self-host a free photobooth for your occasion with the devices you already own.**

[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue.svg)](LICENSE)
[![Node >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](package.json)

> **Beta software — use at your own risk.** BoothStack has no real authentication and is not security-hardened. Run it on a trusted LAN. See [Security](docs/security.md) and the [Wishlist](docs/wishlist.md).

![BoothStack guest experience](docs/assets/hero.png)

BoothStack is a self-hosted photobooth for home parties and gatherings. Run the Booth Web App on an iPad or other touch-screen tablet, and host the Booth Server with Docker for photo storage, email sharing, Immich export, event links, and multi-event setup. The goal is simple: run standalone on your device, or host it for multiple users who configure their own photobooth events. It is free and open-source — a community project, not a commercial product.

## Quick start

### Headless demo

**Live demo:** <https://cas153.github.io/photobooth/>

Try the bundled example Event with no Booth Server. Build the static demo and preview it locally:

```bash
npm install
npm run build:demo
npm run preview -w apps/web
# open http://localhost:4173
```

For hot reload while working on the demo, build the shared contracts once and run only the web dev server:

```bash
npm run build -w packages/shared
npm run dev:web
# open http://localhost:5173/?demo=event
```

The demo runs the guest experience — Attract, Photo templates, Camera/countdown, Camera Effects, stickers, Backdrop, and local download — plus a read-only admin preview. The demo asks for camera permission and uses your real browser camera when allowed, so you can take a real photo and apply effects and stickers; if permission is denied or no camera is available, it falls back to the synthetic demo camera. Server-backed features (photo storage, email delivery, Immich export, event links/QR codes, and admin changes) are disabled and explained in the UI. The GitHub Actions workflow deploys the static build to GitHub Pages; the live demo is at <https://cas153.github.io/photobooth/>. Set **Settings → Pages → Source** to **GitHub Actions** if the URL shows the README instead of the demo.

For a server-backed local test with the synthetic camera, use `http://localhost:5173/?demo=1` (or `?demo=green` for a chroma-green test scene). The headless demo's `?demo=event` mode tries the real camera first and falls back to synthetic.

### Run with Docker

```bash
docker pull ghcr.io/cas153/photobooth:latest
cp .env.example .env   # optional: add Immich / SMTP secrets
docker compose up -d
# open http://localhost:8080
```

The compose file uses `ghcr.io/cas153/photobooth:latest` and mounts `./data`, `./backgrounds`, `./stickers`, and `./themes`. Run `docker compose pull && docker compose up -d` to update. State lives in `./data` (gitignored). `./themes` holds Theme packs (`backdrops/`, `frames/`, `photo-templates/`); `./stickers` holds independent sticker packs; `./backgrounds` is the legacy flat Backdrop fallback. See [Deployment](docs/deployment.md) for LAN/TLS, content mounts, and reverse-proxy notes.

## Start with what you have

You do not need a commercial booth rig. Start with the tablet or laptop camera you already own, or connect a supported USB camera. See [Camera compatibility](docs/cameras.md) for what works and the limits of USB cameras in a web app.

## Guest functions

- Pick a **Photo template** — a single photo or a multi-photo collage.
- Pose with a configurable **countdown** (beep per number + shutter).
- Add **Camera Effects** (10 Instagram-style presets), **stickers**, and a **Backdrop** when enabled.
- Save/download the photo, or enter an email to receive it later.
- Open the event on a phone with the **Open On Your Phone** QR code.

## Host functions

- Create and manage multiple **Events** from the admin page.
- Configure the **Attract Screen**, guest features, **Photo Templates**, sticker packs, **Stage** (backdrop, cutout, brightness/edge), camera source, server hostname, and admin access.
- Review and delete photos, manage the email queue, and export photos to **Immich**.
- Run the Booth Server with Docker and a persistent data volume.

## What the Booth Server adds

The Booth Web App is the guest-facing app; the Booth Server provides the server-backed features:

- Photo storage and per-event photo libraries
- Email delivery queue (SMTP)
- Immich export (per-event album)
- Event links and the **Open On Your Phone** QR code
- Admin page for events, templates, camera/Stage, and access

The bundled headless demo runs without a Booth Server. Broader serverless mode and standalone device support are on the [Wishlist](docs/wishlist.md).

## Privacy & data

- **LAN-first:** the core guest flow talks to your own Booth Server; no third-party cloud is required.
- **Local storage:** photos, config, and the email queue live in `./data` — gitignored.
- **Secrets stay in env:** Immich API keys and SMTP credentials live in `.env`, never in config JSON.
- **Optional exports:** Immich and email only run if you configure them.
- **On-device image processing:** chroma key and AI cutout run in the browser; the AI model is downloaded from a CDN on first use.
- **No analytics or tracking scripts.**

## Screenshots

| | |
|---|---|
| ![Attract screen](docs/assets/attract.png) | ![Photo template picker](docs/assets/template-picker.png) |
| **Attract** | **Photo templates** |
| ![Camera and countdown](docs/assets/camera.png) | ![Editor](docs/assets/editor.png) |
| **Camera + countdown** | **Editor** |
| ![Save and QR](docs/assets/save-qr.png) | ![Admin](docs/assets/admin.png) |
| **Save / QR** | **Admin** |

## Docs

- [Requirements (V1)](requirements.md)
- [Architecture](docs/architecture.md)
- [Modules](docs/modules.md)
- [Glossary](docs/glossary.md)
- [Deployment](docs/deployment.md)
- [Cameras](docs/cameras.md)
- [Security](docs/security.md)
- [Wishlist](docs/wishlist.md)
- [Development](docs/development.md)
- [Theme pack & Photo template schema](docs/theme-packs.md)
- ADRs: [tech stack](docs/adr/0001-tech-stack.md), [camera sources](docs/adr/0002-camera-sources.md), [background replacement](docs/adr/0003-background-replacement.md), [Immich & email](docs/adr/0004-immich-and-email.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

GPL-3.0-only. See [LICENSE](LICENSE). BoothStack is a free and open-source community project — not a commercial product.

## Deployment

See [Deployment](docs/deployment.md).
