# BoothStack Requirements — V1

This is the current-state alignment document for BoothStack V1. It stays high-level; implementation details live in [`docs/`](docs/).

## Product goal

BoothStack is a self-hosted photobooth for home parties and gatherings. The primary reader is the **party host** — someone who wants to maximize fun for their guests using the devices they already own: an iPad or tablet, a camera, lighting, a blank wall, and props. The secondary audience is self-hosted and homelab users who are comfortable running Docker web apps.

The long-term shape is simple: run standalone on your device, or host it for multiple users who configure their own photobooth events. BoothStack is free and open-source under GPL-3.0-only. “Non-commercial” describes the expected audience, not a license restriction.

## Status

**Beta.** Use at your own risk. There is no real authentication and the project has not been security-hardened. Today the Booth Web App normally runs with a Booth Server; the bundled headless demo runs the guest experience without one (REQ-14). Serverless device mode and per-admin accounts are on the [Wishlist](docs/wishlist.md). Run it on a trusted LAN.

## V1 requirements

- **REQ-1 — Self-serve guest flow:** A visitor can move through **Attract → Photo template → Camera/Countdown → Editor → Save** without host intervention.
- **REQ-2 — Events:** A host can create and manage multiple **Events**. Each Event has its own configuration, appearance, guest features, Photo Templates, sticker packs, photo library, and export settings.
- **REQ-3 — Active Event is visitor state:** The active Event is scoped to the visitor (via a cookie), not server-wide. A host can switch Events in the admin page without moving other visitors.
- **REQ-4 — Camera sources:** Guests take photos with the device camera or a supported USB/UVC camera. The host chooses the camera source; guests never pick devices.
- **REQ-5 — Countdown:** Guests get a configurable countdown with one beep per displayed number and a shutter sound. Auto-snap can start the countdown automatically.
- **REQ-6 — Photo templates:** A host can define and enable **Photo Templates** (single photo or multi-photo collage). A template defines the photo slots and foreground frame overlays.
- **REQ-7 — Guest editing:** Guests can apply **Camera Effects** (10 Instagram-style presets) to camera snapshots, add **stickers**, and choose a **Backdrop** when the Event allows it. Camera Effects apply to the camera snapshot only — not to the replaced Backdrop or template frames.
- **REQ-8 — Save and email:** Guests can save/download the finished photo and optionally enter an email for delivery. The Booth Server queues email requests durably and sends via SMTP when configured.
- **REQ-9 — Booth Server storage and exports:** The Booth Server stores photos per Event, serves the admin page and catalogs, and can export photos to an Immich album when configured.
- **REQ-10 — Host admin:** The host can configure the Attract Screen, guest features, Photo Templates, sticker packs, Stage (Backdrop, Cutout, brightness/edge), camera source, server hostname, and admin access. The host can review/delete photos and manage the email queue.
- **REQ-11 — Content packs:** The host can add Theme packs, Sticker packs, and Backdrops as files in the repo/content folders. Theme packs and Photo Templates follow the documented schema in [`docs/theme-packs.md`](docs/theme-packs.md).
- **REQ-12 — Deployment and data safety:** BoothStack runs with Docker and a persistent `./data` volume. Secrets live in `.env`; user data, databases, and `.env*` files are gitignored and never committed.
- **REQ-13 — Device support:** The Booth Web App works on touch-screen tablets and desktop browsers. Camera access requires a secure context (HTTPS or localhost). Native iOS/Android clients are out of scope for V1.
- **REQ-14 — Headless demo:** The Booth Web App can run a bundled example Event with no Booth Server for a static demo. The guest flow (Attract, Photo template, Camera/Countdown, Camera Effects, stickers, local download) works with bundled data and assets, and a read-only admin preview shows camera controls while disabling Event/export/admin writes. Server-backed features (photo storage, email, Immich, event links/QR codes) are disabled and explained.

## Out of scope (V1)

- Encryption at rest for event configuration or credentials.
- Multi-booth clustering or multi-instance orchestration.
- Native iOS or Android applications.
- Renaming the GitHub repository slug (`photobooth` stays for now).
- Per-admin accounts and forward-auth authentication (wishlist).
- SQLite persistence (wishlist).
- Standalone device/iPad mode without a Booth Server (wishlist; the headless demo is a static example Event, not a full standalone booth).
- Fully offline AI cutout model (wishlist).

## Wishlist

- **Forward-auth user authentication** — provider-agnostic authentication in front of the admin page.
- **SQLite persistence** — replace the current JSON state/config files with a SQLite database.
- **Admin accounts** — admins own their Events; passwords, API keys, and Event configuration are isolated per admin.
- **Broader serverless mode** — run custom Events and content packs without a Booth Server; today the bundled headless demo is the serverless example Event.
- **Security hardening** — audit the admin surface, photo endpoints, and deployment guidance before leaving beta.
- **Standalone device mode** — package instructions for running on an iPad/tablet without a server (TBD).
- **Fully offline AI cutout** — vendor the segmentation model/WASM so no CDN download is needed.
- **Improved USB/PTP camera support** — reduce the current best-effort USB camera caveats.
