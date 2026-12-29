# ADR 0004 — Post-event export: Immich API upload + durable email queue

Date: 2026-12-27
Status: Accepted

## Context

Requirements: guests may enter an email to receive their photo (mapping of
email→photo id saved "in a json file on device for later sending"); after the
event, "web services will upload to immich and send emails based off of backend
configuration." `agent-design.md` flags the open question: Immich **API upload
into an album** vs **writing into an Immich external-library folder**.

## Decision

**Immich: API upload into a per-event album** (option 1 from `agent-design.md`).

- Upload: `POST {baseUrl}/api/assets` — multipart with `assetData` (file),
  `deviceAssetId`, `deviceId`, `fileCreatedAt`, `fileModifiedAt`, authenticated
  with the `x-api-key*** header. Response `{"status":"created"|"duplicate","id":…}`
  gives idempotent retries for free (200 + existing id on duplicate).
- Album add: `PUT {baseUrl}/api/albums/{albumId}/assets` with `{"ids":[…]}`
  (stable endpoint, v1→v2). Bulk variant `PUT /api/albums/assets` exists for
  multi-album; single-album booth use keeps it simple.
- Rationale: guests get a shareable album/link per event immediately without
  host-side filesystem coupling; no risk of corrupting an external library;
  duplicate detection is built in. External-library writes remain a config
  option only if the host explicitly mounts one (out of MVP scope).
- The Immich API key lives in **env** (`IMMICH_API_KEY`), never in
  `data/config.json`. Base URL and enabled can be set in env or the admin UI
  (env overrides); the album ID is stored per event in that event's config and
  is never overridden by server env, so each event exports to its own album.
  The admin UI configures URL/album id per event and shows connection status.

**Email: durable queue + SMTP send.**

- `POST /api/photos/:id/email` appends `{email, photoId, file, status, …}` to
  `data/email-queue.json` **before** attempting delivery (durable-first, per the
  offline-queue idea in `agent-design.md`), then tries immediate delivery via
  nodemailer/SMTP when configured.
- Statuses: `queued → sending → sent | failed`. An admin "flush queue" action
  retries failures; the queue file is the source of truth for "later sending".
- SMTP credentials come from env (`SMTP_HOST/PORT/USER/PASS/FROM`); the admin UI
  configures subject/template and shows queue state. Without SMTP config the
  queue still accumulates and can be flushed after the fact.

## Consequences

- Photo files are stored under `data/photos/` (Docker volume) with sha256-named
  dedupe; the queue and Immich export reference those paths/ids.
- `POST /api/admin/export/immich` uploads any photo not yet exported and records
  returned Immich asset ids on the photo metadata (idempotent re-runs); album
  adds use the event's own album id.
- No secrets in the repo or config JSON; docker-compose wires env through.