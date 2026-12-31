# Security

BoothStack is **beta** software. Use it at your own risk. It has no real authentication and has not been security-hardened.

## Current posture

- **Trusted LAN only.** Do not expose the Booth Server directly to the public internet without putting it behind your own reverse proxy, authentication, and TLS.
- **Shared admin code.** The admin page is protected by a single admin code configured with `ADMIN_CODE`. Everyone with that code shares the same admin access. Per-admin accounts and forward-auth are on the [Wishlist](wishlist.md).
- **No user accounts.** Visitors are identified only by a cookie for their active Event; there are no guest logins or profiles.
- **No encryption at rest.** Photos, Event config, email addresses in the queue, and integration state are stored as plain files under `data/`. If someone has direct access to the Booth Server or its data directory, they can read everything. Encryption at rest is explicitly out of scope for V1.
- **No analytics or tracking scripts.** The app does not include telemetry.

## Secrets

Keep secrets in environment variables / `.env`, never in `data/` config files or git:

- `ADMIN_CODE` — the shared admin code. Change it from the default.
- `IMMICH_API_KEY` — Immich API key.
- `SMTP_USER` / `SMTP_PASS` — SMTP credentials.

`.env` and `.env.*` are gitignored (except `.env.example`). Shell/Docker environment variables take precedence over `.env`.

## User data and git

Runtime data lives in `data/` and is gitignored. The repository ignores:

- `data/*` (except `data/.gitkeep`)
- `.env`, `.env.*` (except `.env.example`)
- `*.db`, `*.sqlite`, `*.sqlite3` (database files, if you add SQLite later)

**Never commit** photos, Event configs, email queues, databases, `.env` files, or API keys. Before committing, check:

```bash
git ls-files | grep -E '(^data/|\.db$|\.sqlite|\.env$)' || true
```

If a secret is ever committed, rotate it and remove it from history.

## Network and browser

- Camera access requires a secure context (`https://` or `http://localhost`). On a LAN tablet, use a TLS reverse proxy — see [Deployment](deployment.md).
- The core guest flow talks to your own Booth Server; no third-party cloud is required.
- Optional integrations make outbound connections only when configured: SMTP for email and the Immich API for export.
- AI cutout loads its MediaPipe model from a CDN on first use. If you need fully offline operation, vendor the model/WASM (see the [Wishlist](wishlist.md)).
- The Booth Server serves the built app and content assets; protect it with your network/reverse-proxy controls.

## Known gaps

- No per-admin isolation of Event configuration, API keys, or passwords.
- No rate limiting, CSRF hardening, or audit logging.
- No encryption at rest.
- Admin code is a single shared secret, not a user account system.
- The project has not undergone a security audit.

## Wishlist

- Forward-auth user authentication.
- SQLite persistence with admin accounts and per-admin Event ownership/isolation.
- Security hardening pass before leaving beta.
- Fully offline AI model.

See [Wishlist](wishlist.md) and [Requirements](../requirements.md).
