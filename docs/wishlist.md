# Wishlist

These are ideas for after the V1 beta. They are **not** shipped commitments.

## Authentication and accounts

- **Forward-auth user authentication** — provider-agnostic auth in front of the admin page (for example, your existing reverse-proxy auth). This is the planned first step before per-admin accounts.
- **Admin accounts with per-admin isolation** — each admin owns their Events. Passwords, API keys, and Event configuration are isolated between admins. Encryption at rest is intentionally not part of this: direct access to the server/data directory exposes everything.

## Persistence

- **SQLite persistence** — replace the current JSON files (`data/state.json`, per-Event `config.json`, email queues) with a SQLite database.

## Standalone and headless modes

- **Server/browser decoupling** — split server-backed features (storage, sharing, admin) from the browser app so the guest experience can run without a Booth Server.
- **Headless demo** — an example Event that runs the guest experience on GitHub Pages with no real service, plus a read-only admin preview that shows camera controls but disables Event/export features.
- **Standalone iPad/tablet mode** — instructions for loading the Booth Web App on an iPad without a server (TBD). The Booth Server is still the path for Immich/email sharing and phone QR collaboration today.

## Security and operations

- **Security hardening** — audit the admin surface, photo endpoints, and deployment guidance before leaving beta.
- **Fully offline AI cutout** — vendor the segmentation model/WASM so no CDN download is required.

## Cameras

- **Improved USB/PTP camera support** — reduce the current best-effort USB caveats and add a PTP/gphoto2 bridge for cameras without UVC (for example, Sony A7R III).

## Out of scope (V1)

- Encryption at rest.
- Multi-booth clustering or multi-instance orchestration.
- Native iOS or Android applications.
- Renaming the GitHub repository slug.
