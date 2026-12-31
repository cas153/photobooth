# BoothStack

**Self-host a free photobooth for your occasion with the devices you already own.**

[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue.svg)](LICENSE)
[![Node >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](package.json)

> **Beta software — use at your own risk.** BoothStack has no real authentication and is not security-hardened. Run it on a trusted LAN. See [Security](docs/security.md) and the [Wishlist](docs/wishlist.md).

![BoothStack guest experience](docs/assets/hero.png)

BoothStack is a self-hosted photobooth for home parties and gatherings. Run the Booth Web App on an iPad or other touch-screen tablet, and host the Booth Server with Docker for photo storage, email sharing, Immich export, event links, and multi-event setup. The goal is simple: run standalone on your device, or host it for multiple users who configure their own photobooth events. It is free and open-source — a community project, not a commercial product.

## Quick start

### Headless demo (coming soon)

A headless demo is planned for GitHub Pages: an example event that runs the guest experience without a real server. Until it ships, try the local demo camera:

```bash
npm install
npm run dev
# open http://localhost:5173/?demo=1
```

### Run with Docker

```bash
cp .env.example .env   # optional: add Immich / SMTP secrets
docker compose up -d
# open http://localhost:8080
```

State lives in `./data` (gitignored). `./backgrounds` and `./stickers` are mounted content folders; `./themes` holds Theme packs read by the Booth Server. See [Deployment](docs/deployment.md) for LAN/TLS, content mounts, and reverse-proxy notes.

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

Serverless/headless mode is on the [Wishlist](docs/wishlist.md).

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
