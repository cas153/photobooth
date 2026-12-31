# Bug Fix Queue

Context log for large feature changes to this project. Entries explain why the
code changed and are referenced from the git commit message (see `AGENTS.md`).
Discussions about the codebase are answered directly and are not logged here.

## Queue

| ID | Status | Priority | Reported | Title |
|----|--------|----------|----------|-------|
| BUG-001 | done | P1 | 2026-12-29 | Missing beep on "1" in 3-2-1 countdown |
| BUG-002 | done | P2 | 2026-12-29 | AI segmentation live preview lag and props disappearing |
| BUG-003 | done | P1 | 2026-12-29 | Event URL loading mutates active event; active event should be per-user |
| BUG-004 | done | P2 | 2026-12-29 | Crowd collaboration: "Open On Your Phone" QR button/dialog |
| BUG-005 | done | P2 | 2026-12-29 | Upload finalized photo to Immich on "Next guest" |
| BUG-006 | done | P2 | 2026-12-29 | Auto-commit milestones when an issue is closed |
| BUG-007 | done | P2 | 2026-12-29 | Immich album ID should be per-event, not server-wide |
| BUG-008 | done | P2 | 2026-12-29 | Reorganize admin panel: split event config from global settings |
| BUG-009 | done | P1 | 2026-12-29 | Overhaul asset system: theme packs + photo collage templates |
| BUG-010 | done | P1 | 2026-12-29 | Collage template preview in guest picker and admin |
| BUG-011 | done | P2 | 2026-12-29 | Apply GNU GPLv3 license to the project |
| BUG-012 | done | P2 | 2026-12-29 | Preview attract screen and active background in event settings |
| BUG-013 | done | P2 | 2026-12-29 | Pause admin camera preview by default until clicked |
| BUG-014 | done | P1 | 2026-12-29 | Auto-snap photos setting and configurable snapshot countdown |
| BUG-015 | done | P2 | 2026-12-29 | Tabbed admin settings layout |
| BUG-016 | done | P2 | 2026-12-29 | Photo Templates tab and active Sticker Packs |
| BUG-017 | done | P2 | 2026-12-29 | Attract theme colors and labels |
| BUG-018 | done | P2 | 2026-12-29 | Sticker drag selects background instead of sticker |
| BUG-019 | done | P2 | 2026-12-29 | Show event URL on QR code screen |
| BUG-020 | done | P2 | 2026-12-29 | Camera snapshot filters with Instagram-style effects |
| BUG-021 | done | P2 | 2026-12-30 | Overhaul GitHub documentation (README, requirements, module glossary) |
| BUG-022 | done | P2 | 2026-12-30 | Decouple server-backed features from Booth Web App for headless demo |
| BUG-023 | done | P2 | 2026-12-30 | BoothStack branding refactor (packages + visible strings) |
| BUG-024 | done | P2 | 2026-12-31 | Theme backdrops refactor, sticker consolidation, and Party demo bundle |
| BUG-025 | done | P1 | 2026-12-31 | Auto-detect real camera for headless demo |
| BUG-026 | done | P2 | 2026-12-31 | Code health: glossary terminology, dead code, and required-feature tests |
| BUG-027 | done | P2 | 2026-12-31 | Presubmit Google Style check for changes over 100 lines |
| BUG-028 | done | P2 | 2026-12-31 | Refactor code to follow Google TypeScript Style Guide |
| BUG-029 | done | P2 | 2026-12-31 | Docker deployment publishing to ghcr.io/cas153/photobooth:latest |

## Entry template

```markdown
### BUG-<nnn> — <title>
- **Status:** queued | in_progress | done
- **Priority:** P0 | P1 | P2 | P3
- **Reported:** YYYY-MM-DD
- **Request:** <verbatim intent>
- **Repro / context:** <steps or observed behavior>
- **Acceptance criteria:**
  - <criterion>
- **Resolution:** <what changed>
- **Verified:** <commands/results>
```

## Entries

### BUG-001 — Missing beep on "1" in 3-2-1 countdown
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-29
- **Request:** The 3-2-1 snapshot countdown is missing the beep sound on "1".
- **Repro / context:** Tap the shutter; the countdown shows 3, 2, 1. Only 3
  and 2 beep; the "1" tick is silent before the shutter click.
- **Clarification:** The original written requirement was wrong for the
  3-2-1 sequence. It should play **3 beeps** (one for each displayed number
  3, 2, 1) followed by the camera click after.
- **Acceptance criteria:**
  - One beep plays for each displayed countdown number (3, 2, 1).
  - The final beep on "1" uses the higher pitch (`playBeep(1)`).
  - After the countdown finishes, the shutter/camera click plays at capture.
- **Resolution:** Updated `apps/web/src/components/CameraScreen.tsx` and
  `apps/web/src/hooks/useCountdown.ts` to call `playBeep` for every countdown
  tick; updated `apps/web/src/lib/sound.ts`, `requirements.md`, and `README.md`
  to document three beeps.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 72 passed (server 37, web 35)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)

### BUG-002 — AI segmentation live preview lag and props disappearing
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** The AI segmented chroma key could use improvements: the delay
  in the background mask over the camera feed is noticeable, and props held
  up often disappear.
- **Repro / context:** Use the camera screen with a background selected in AI
  cutout mode. The composited preview's cutout mask updates slower than the
  live video, so the person/background edge visibly lags. Holding props (hats,
  signs, toys) near the body causes them to be dropped from the cutout because
  the selfie segmentation model only predicts the person.
- **Acceptance criteria:**
  - Investigate and document the causes of the mask lag and prop loss.
  - Reduce the live-preview mask latency where practical without regressing
    chroma-key mode or the AI-unavailable fallback.
  - Preserve non-background props in AI mode where feasible.
  - Verify with `npm run typecheck`, `npm run test`, and `npm run build`.
- **Resolution:**
  - **Lag root cause:** `maskToBuffer` in `apps/web/src/lib/segmenter.ts`
    treated GPU masks as texture-only because `hasFloat32Array()` /
    `hasUint8Array()` return false for GPU textures, even though
    `getAsFloat32Array()` reads them back. That forced the slow CPU delegate.
    It now reads GPU masks directly and only falls back to CPU on readback
    errors. Also switched the selfie model to the 16:9 landscape variant
    (`selfie_segmenter_landscape`, 256×144, ~2× faster), use the VIDEO callback
    API to avoid extra result copies, and lowered the mask-loop pacing floor
    from 100 ms to 16 ms in `apps/web/src/components/CameraScreen.tsx` and
    `apps/web/src/lib/live-preview.ts`.
  - **Prop preservation:** added `chromaCoverage()` to
    `apps/web/src/lib/chroma.ts`. In AI mode, `computeMask` now detects whether
    the frame actually has a chroma-key backdrop (coverage > 20% within 0.15
    of the configured key colour) and, when it does, unions the chroma mask
    with the AI person mask so props classified as background are kept. A
    normal room does not trigger the union.
  - Added `chromaCoverage` unit tests and updated ADR 0003 to reflect the live
    preview, landscape model, GPU readback, and chroma-assisted prop union.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 76 passed (server 37, web 39)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)
  - Local demo on `:8080/?demo=1`, AI cutout with Beach: console shows
    `Graph successfully started running.` with no GPU-readback/CPU-fallback
    warning; preview canvas is 480×270 and composites the Beach background.
  - Synthetic prop test in the browser: chroma coverage 0.758 (> 0.2), prop
    chroma alpha 255, AI alpha 0, union alpha 255 — prop preserved.

### BUG-003 — Event URL loading mutates active event; active event should be per-user
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-29
- **Request:** Refine event functionality. Loading an event URL changes the
  active event. The active event should be user state, not server-wide state;
  an admin should not switch one person from one event to another. Add tests
  around event handling.
- **Repro / context:** Opening an event URL (e.g., `/e/<code>`) appears to
  mutate the server-wide active event, affecting other clients. Admin event
  switching should not change another user's active event.
- **Acceptance criteria:**
  - Loading an event URL does not change the server-wide active event.
  - Active event is tracked per user/session (client-side or session-scoped)
    rather than server-wide.
  - Admin switching an event does not change other users' active event.
  - Tests cover event URL loading, per-user active event, and admin-switching
    isolation.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:**
  - Added `apps/server/src/lib/request-event.ts` with a `pb_event` cookie
    (`eventIdFromRequest` / `setEventCookie`) and an `x-event-id` header
    fallback.
  - `EventStore` no longer mutates the server-wide active event on create or
    switch: `activate()` was removed, `defaultId()` is now only the fallback for
    users without a cookie, `list(activeId?)` marks the active event for the
    requesting user, and `has()` validates event ids.
  - `EventRuntime` caches services per event (`forEvent(eventId)`, `forget()`);
    `runtime.current` remains the default fallback. Public, admin and static
    routes resolve the user's event from the request cookie.
  - `/e/:code` now sets the user's `pb_event` cookie and serves the app without
    activating the event server-wide. Admin create/switch routes update only the
    requesting user's cookie; delete updates the cookie to the fallback only when
    the deleted event was the user's active one.
  - Updated server tests for EventStore semantics and added HTTP coverage for
    event URL cookie selection, admin-switch isolation, fresh-user fallback,
    unknown-cookie fallback, and per-event photo libraries/static files.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 77 passed (server 38, web 39)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)
  - Real HTTP cookie check against a temp-data server on `:8093`: creator cookie
    gets `Second`, fresh user without cookie gets `Photobooth`; `/e/<first>`
    cookie gets `Photobooth`; `/e/<second>` cookie gets `Second`; fresh user
    without cookie still gets `Photobooth`.

### BUG-004 — Crowd collaboration: "Open On Your Phone" QR button/dialog
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** Add a feature request to encourage crowd collaboration — start
  with an "Open On Your Phone" button on the user main page (bottom left
  corner) that temporarily shows a QR code in a dialog (30 seconds auto
  closing with a close button).
- **Repro / context:** The user main page currently has no phone-sharing
  affordance. The button should open a dialog with a QR code pointing to the
  event URL (likely the short link `/e/<code>` or the app URL). The dialog
  auto-closes after 30 seconds and has a close button.
- **Acceptance criteria:**
  - "Open On Your Phone" button appears bottom-left on the user main page.
  - Clicking it opens a dialog showing a QR code for the current event URL.
  - Dialog auto-closes after 30 seconds and has a close button.
  - QR code is scannable and points to the correct URL.
  - Tests cover button presence, dialog open/close, and auto-close.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:**
  - Added `EventInfo` to the shared contract and a public `GET /api/event`
    route that returns the current user's event `{ id, name, code }` (resolved
    from the `pb_event` cookie). Added `EventStore.get(id)` and
    `BoothApi.getEventInfo()`.
  - Added `apps/web/src/components/PhoneQrDialog.tsx`, which renders a modal
    dialog with a locally generated QR code (`qrcode-generator`), a Close
    button, and a 30-second auto-close timer.
  - Added an "📱 Open On Your Phone" button to the bottom-left of
    `AttractScreen`; clicking stops event propagation so it does not start the
    booth, fetches the current event, and opens the dialog. Added matching CSS
    in `styles.css`.
  - Added server coverage for `/api/event` and jsdom component tests for the
    button, dialog open/close, QR image, manual close, and 30-second auto-close.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 82 passed (server 39, web 43)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)
  - Browser check against a temp-data server on `:8093`: the button renders
    bottom-left (computed `bottom: 19.2px`, `left: 19.2px`); clicking opens the
    dialog with a QR image whose alt URL is `http://localhost:8093/e/uh1db0`;
    the Close button dismisses the dialog.

### BUG-005 — Upload finalized photo to Immich on "Next guest"
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** Small bug fix: when a photo is finalized (by pressing the "next
  guest" button), upload it to Immich if available.
- **Repro / context:** After capture and editing, pressing "Next guest"
  finalizes the photo. If Immich is configured/available, the finalized photo
  should be uploaded. Currently it is not uploaded (or only uploaded
  elsewhere).
- **Acceptance criteria:**
  - On "Next guest" finalization, upload the finalized photo to Immich when
    Immich is configured/available.
  - Existing upload/delete flow and error handling remain intact.
  - Tests cover the upload trigger and the Immich-unavailable fallback.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:**
  - Added `ImmichPhotoResult` to the shared contract and
    `uploadPhotoToImmich()` in `apps/server/src/modules/immich.ts`. It returns
    `skipped: true` when Immich is not configured/enabled, reuses an existing
    `immichAssetId`, uploads the stored photo, records the asset id, attempts
    the album add, and reports failures without throwing.
  - Added public `POST /api/photos/:id/immich`, which resolves the user's event,
    returns 404 for an unknown photo, and returns the upload result.
  - Added `BoothApi.uploadPhotoToImmich(photoId)` to the web API facade.
  - `SaveScreen`'s "Next Guest" handler now kicks off the Immich upload for
    the finalized photo and resets the booth immediately. Upload errors are
    caught so the guest flow is never blocked; the photo remains on the booth
    and can still be exported from admin.
  - Added server unit tests for the skipped and successful single-photo paths,
    HTTP tests for the unavailable fallback, unknown-photo 404, and configured
    upload with a mocked Immich fetch, plus jsdom tests proving "Next Guest"
    triggers the upload and still restarts when it fails.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 89 passed (server 44, web 45)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)

### BUG-006 — Auto-commit milestones when an issue is closed
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** Github is now live. Let's automatically commit our milestones each
  time an issue is closed.
- **Repro / context:** The repository now has a live GitHub remote. Milestones
  are tracked as `BUG_QUEUE.md` entries; closing one (moving it to `done`)
  currently leaves the working tree uncommitted. We want the milestone committed
  automatically when an issue is closed.
- **Acceptance criteria:**
  - Define "issue closed" as a `BUG_QUEUE.md` entry moving to `done` (the
    project's issue queue).
  - Add a project rule in `AGENTS.md` requiring a commit after each closed
    issue.
  - Add a helper script that verifies the entry is `done`, stages the working
    tree, and commits with a message referencing the BUG ID(s).
  - Commit the current closed milestones (BUG-001, BUG-002) using the new
    process.
  - `npm run typecheck`, `npm run test`, `npm run build` pass before the commit.
- **Resolution:**
  - Added `scripts/commit-milestone.mjs`. It accepts one or more comma-separated
    BUG IDs and a commit message, verifies every referenced `BUG_QUEUE.md`
    entry is `done`, stages all changes (`git add -A`), and commits with the
    BUG ID(s) appended to the message.
  - Added the "Milestone commits (project rule)" section to `AGENTS.md`: close a
    queue entry, pass the verification gates, then run the helper; push when
    the remote is live.
  - Used the helper to commit the already-closed milestones BUG-001 and BUG-002
    as `6c6e509` (includes the modular refactor and the BUG-006 automation).
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 76 passed (server 37, web 39)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)
  - `node scripts/commit-milestone.mjs BUG-001,BUG-002 ...` — created commit
    `6c6e509` on `main`.


### BUG-007 — Immich album ID should be per-event, not server-wide
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Let's make album ID a property of the event and not the server. Each event should have its own album if we're using this integration."
- **Repro / context:** `resolveImmichConfig()` currently lets `IMMICH_ALBUM_ID` from the environment override every event's `immich.albumId`. The startup log reports a single server-wide album, and `EventStore.create()` inherits the base event's album ID, so multiple events can share one album.
- **Acceptance criteria:**
  - `resolveImmichConfig()` ignores `IMMICH_ALBUM_ID`; `albumId` always comes from the event's config.
  - Each event has an independent `immich.albumId`; creating a new event starts with an empty album ID (does not inherit the base event's album).
  - Admin UI copy/labels clarify the album ID is per-event and env `IMMICH_ALBUM_ID` is no longer used.
  - Startup log no longer reports a single server-wide album.
  - Tests cover per-event album isolation, env album not overriding event config, new event not inheriting album ID, and Immich upload/export using the event's album.
  - `.env.example` and ADR 0004 are updated for per-event album IDs.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:**
  - `resolveImmichConfig()` now always uses the event config's `albumId`; the
    server-level `IMMICH_ALBUM_ID` env var is ignored. `IMMICH_ENABLED` and
    `IMMICH_BASE_URL` env overrides remain booth-wide.
  - `EventStore.create()` clears `immich.albumId` when creating a new event so
    it cannot inherit the base event's album; other Immich settings still
    inherit.
  - Startup log now reports `album: per-event (admin page)` instead of a single
    env album id.
  - Admin UI copy and the album field label now make clear the album ID is
    configured per event. `.env.example`, `README.md`, ADR 0004, and
    `agent-design.md` were updated accordingly.
  - Added tests for `resolveImmichConfig` ignoring `IMMICH_ALBUM_ID`,
    `EventStore.create()` clearing the album id, and the HTTP Immich upload
    using the event's album id rather than the env album.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 92 passed (server 47, web 45)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)

### BUG-008 — Reorganize admin panel: split event config from global settings
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Reorganize admin panel. First we need to split event configuration with global server configuration. The event should be visible with a one-line dropdown with a 'Manage' button beside it that opens the event selection). Below the event all event settings should go into the following groupings: Event Layout, Photo Library, Integrations, Guest Features. Global settings should be below it: Server (server hostname), Admin (set Admin code), Camera."
- **Repro / context:** The admin panel currently groups everything behind tabs (Camera, Behavior, Event & appearance, Integrations, Library) and mixes event management with event config. Event-scoped and booth-global settings are not clearly separated.
- **Acceptance criteria:**
  - Admin panel separates per-event configuration from booth-global configuration.
  - Top event row shows a one-line event dropdown with a "Manage" button beside it; the Manage button opens the event selection/management UI (switch, create, delete).
  - Event settings are grouped under: Event Layout, Photo Library, Integrations, Guest Features.
  - Global settings are grouped under: Server (server hostname), Admin (set Admin code), Camera.
  - Existing admin functionality remains intact: config edits, event switching/creating/deleting, photo library, Immich, email queue, admin code, and camera settings.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:**
  - Replaced the admin tabs with a single-page layout. The top event bar is a one-line
    event `<select>` plus a **Manage** button that toggles the event selection/management
    panel (switch, create, delete, copy links).
  - Event settings are grouped as **Event Layout**, **Photo Library**, **Integrations**
    (Immich + Email), and **Guest Features** (guest options, background replacement,
    Look editor). Global settings are **Server** (hostname), **Admin** (code), and
    **Camera**.
  - Added a booth-global `serverHostname` setting in `data/state.json`, with
    `/api/admin/server` GET/PUT, and included it in `EventInfo`. Event links, the
    admin copy-link button, and the "Open On Your Phone" QR dialog now use it
    (falling back to the page origin when blank).
  - Moved camera settings out of per-event config into booth-global state
    (`data/state.json`), merging them into `/api/config` and event activation
    responses. `PUT /api/admin/config` intercepts `camera` patches and updates
    the global camera instead of the event config. Existing state.json files
    migrate the default event's camera into global state.
  - Added `apps/web/src/lib/event-url.ts` for shared event URL building.
  - Added tests for global server hostname/camera storage and migration, HTTP
    server/camera endpoints, the admin screen layout (event dropdown, Manage
    panel, section headings), server-hostname saving, and QR URL hostname use.
- **Verified:**
  - `npm run typecheck` — exit 0 (shared, server, web)
  - `npm run test` — 99 passed (server 51, web 48)
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded)
  - Manual browser check on a scratch server: admin page renders Event Layout,
    Photo Library, Integrations, Guest Features, Global settings, Server, Admin,
    Camera; Manage opens the event list; server hostname saves and the phone QR
    link becomes `http://booth.example.com/e/<code>`.

### BUG-009 — Overhaul asset system: theme packs + photo collage templates
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-29
- **Request:** "Overhaul the asset system to handle multiple theme packs of backgrounds, photo frames (foreground assets), and stickers. Packs will start with the following "wedding, party, christmas, halloween, easter, birthday, graduation". Let's add a new requirement to the md file to allow guests to select which photo to take for the photo booth from a photo collage template. Photo collages will be template driven of 1-5 photos configured off of json files that will give x1,y1,x2,y2 for each image taken with dimenisons mapping to the chosen background base image, and it will define their foreground element images x1,y1,x2,y2 on top (for photo frames). Document this schema so that human artists and image generating AI agents know how to make themes. The user flow is: Press start, select a photo collage template (from active templates), take 1-5 photos based on the template they chose, then apply stickers and effects, then share/next guest. Background selection will not be done by the user because the templates will handle the theme."
- **Repro / context:** The current asset system has flat `backgrounds/` and `stickers/<pack>/` directories and a single-photo capture flow. Guests choose a background separately. The feature request introduces theme packs that bundle backgrounds, frames, and stickers, and replaces per-guest background selection with a template picker that drives 1–5 photo capture.
- **Acceptance criteria:**
  - Asset system supports multiple theme packs; each pack contains backgrounds, photo frames (foreground assets), stickers, and collage templates.
  - Initial theme packs: wedding, party, christmas, halloween, easter, birthday, graduation.
  - Theme pack and collage template schema is documented for human artists and image-generating AI agents (see `docs/theme-packs.md`).
  - Collage templates are JSON-driven with 1–5 photo slots; each slot defines `x1,y1,x2,y2` in the background base image's pixel coordinate space.
  - Templates define optional foreground frame elements with `x1,y1,x2,y2` drawn on top of the photo collage.
  - Guest flow: press Start → select an active photo collage template → take 1–5 photos per template → apply stickers and effects → share / next guest.
  - Guests do not select a background directly; the chosen template determines the theme/background.
  - Admin UI can manage theme packs and active collage templates (at minimum activate/deactivate templates per event).
  - Existing capture, stickers/filters, save/email, Immich, and event flows continue to work.
  - Tests cover schema validation, template slot mapping, multi-photo capture, and asset pack loading.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:** Implemented theme packs under `themes/<pack>/` (`theme.json` + backgrounds/frames/stickers/collages) for the initial seven packs (wedding, party, christmas, halloween, easter, birthday, graduation). Added shared contract types (`ThemePack`, `CollageTemplate`, `CollageConfig`, `validateCollageTemplate`), a theme-aware `ContentCatalog` (with legacy fallback), `/api/themes` + `/api/collages`, and `/themes/` static serving. Added the guest `TemplateScreen` picker, multi-photo capture/composition in `App.tsx` and `lib/collage.ts` (1–5 slots, foreground frames), template background preview/progress in `CameraScreen`, hidden background picker in `EditorScreen`, and a Photo collages admin section for the active pack and template toggles. Schema documented in `docs/theme-packs.md`; requirements updated.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 119 passed (server 54, web 65); `npm run build` — exit 0. Manual browser check on a scratch server: template picker listed the active collage templates, a 3-photo template captured three photos and produced a 1200×1800 collage canvas with the frame drawn on top, save screen showed “Photo saved ✓”, and admin pack switching / template toggling persisted to config (`activeThemePackId: party`, `activeTemplateIds: [party-classic-3]`).

### BUG-010 — Collage template preview in guest picker and admin
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-29
- **Request:** "When the guest is selecting a frame, please show a preview of the background, frame overlays, and a box for each photo taken with a number representing its order. This preview should also be used in the event admin to enable/disable templates for the event."
- **Repro / context:** The guest template picker currently shows only the background thumbnail plus text, and the admin Photo collages list shows only template names/photo counts. Neither surfaces the frame overlays or the numbered photo-slot layout, so guests and admins cannot see how a template will compose before selecting or enabling it.
- **Acceptance criteria:**
  - Guest template picker shows a preview for each active template: background image, all foreground frame overlays at their template coordinates, and a box for each photo slot with a number representing capture order (1, 2, 3, …).
  - The same preview component is used in the admin Photo collages section for each template alongside its enable/disable toggle.
  - Preview scales to fit its container while preserving the background aspect ratio; slot and frame positions remain accurate.
  - Preview supports 1–5 photo slots and optional foregrounds.
  - Tests cover preview rendering (background, foregrounds, numbered boxes) and its use in the guest picker and admin UI.
  - `npm run typecheck`, `npm run test`, `npm run build` pass.
- **Resolution:** Added a reusable `CollagePreview` component (`apps/web/src/components/CollagePreview.tsx`) that renders the template background, foreground frame overlays at their template rectangles, and a numbered box for each photo slot in capture order (percentages scale with the background aspect ratio). The guest `TemplateScreen` now uses the preview in each template card, and the admin Photo collages section renders the same preview beside each template’s enable/disable toggle. Added preview styles and tests covering background/frame/numbered-box rendering, 1–5 photo slots, and guest/admin integration.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 121 passed (server 54, web 67); `npm run build` — exit 0. Manual browser check: the guest template picker on the demo server showed both active templates with background, frame overlay, and numbered photo boxes (1,2,3 and 1); the admin Photo collages section on a scratch server showed the same previews beside the enable/disable toggles.

### BUG-011 — Apply GNU GPLv3 license to the project
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Apply GNU GPLv3 license to the project"
- **Repro / context:** The repository had no `LICENSE` file and no license field in `package.json`, so the project's licensing terms were not declared.
- **Acceptance criteria:**
  - Add the full GNU GPLv3 license text to `LICENSE` at the repository root.
  - Declare `GPL-3.0-only` in the root and workspace `package.json` manifests.
  - Document the license and copyright notice in `README.md`.
  - Verification gates pass.
- **Resolution:** Added the full GNU GPLv3 text (674 lines) to `LICENSE`, set `"license": "GPL-3.0-only"` in `package.json`, `apps/web/package.json`, `apps/server/package.json`, and `packages/shared/package.json`, and added a License section to `README.md` with the copyright notice.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 121 passed (server 54, web 67); `npm run build` — exit 0. `LICENSE` contains the full GPLv3 text (674 lines).

### BUG-012 — Preview attract screen and active background in event settings
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "On the event settings add a preview the attract screen and the active background"
- **Repro / context:** The admin Event settings section edits the attract-screen title, theme colors, menu background and default background, but the page gives no visual preview of how the attract screen will look or which background is currently active. Admins have to leave the admin page to see the result.
- **Acceptance criteria:**
  - Event settings includes a preview of the guest attract screen (title, menu background, tap hint) using the draft event config.
  - Event settings includes a preview of the active background selected by `behavior.defaultBackgroundId`, showing the image or a “None” placeholder.
  - Both previews update live as the admin changes title, theme colors, menu background, and default background.
  - Attract preview uses the same background rendering logic as the guest `AttractScreen`.
  - Tests cover the preview rendering and live updates; verification gates pass.
- **Resolution:** Added `AttractPreview` and `ActiveBackgroundPreview` components and a new **Preview** card at the top of Event settings. The attract preview renders the draft title, menu background (image or gradient/color), tap hint, gear and phone-QR controls; the active-background preview renders the image for `behavior.defaultBackgroundId` with a “None” placeholder when unset. Made `setBehavior` update the draft optimistically so the default-background preview is live, and changed `saveConfig` to merge only patched keys from the server response so unsaved title/menu-background edits are not overwritten by unrelated saves. Added preview styles and tests for both components plus the admin live-update flow.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 127 passed (server 54, web 73); `npm run build` — exit 0. Manual browser check on a scratch admin: the Preview card showed the attract screen (title, menu background, tap hint, gear, QR) and active background (None initially); editing title and menu background updated the attract preview live; selecting a default background updated the active-background preview to the chosen image while preserving the unsaved title and menu-background edits.

### BUG-013 — Pause admin camera preview by default until clicked
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "In the settings page pause the camera preview by default (with a slashed-through eye icon) until the user clicks the preview and opens the camera."
- **Repro / context:** Opening the admin settings page immediately calls `openCamera()` in `LookEditor`, starting the live camera feed before the admin has asked for it. This is surprising for privacy/performance and shows a live feed where a paused placeholder would be clearer.
- **Acceptance criteria:**
  - Admin settings camera preview starts paused and does not open the camera on mount.
  - Paused preview shows a slashed-through eye icon overlay with a clear hint to open the camera.
  - Clicking the preview opens the camera and starts the live preview; the paused overlay disappears.
  - Camera errors still fall back to the sample subject with a Retry camera button.
  - Tests cover the initial paused state, the eye-off overlay, and clicking to open the camera.
  - Verification gates pass.
- **Resolution:** Added a `'paused'` camera state to `LookEditor` and made it the initial state. The camera lifecycle effect now opens only after `cameraRequested` is set by clicking the preview; the sample fallback skips the paused state. The preview canvas is wrapped in a relative `.look-canvas-wrap` with a clickable `.look-preview-paused` overlay showing a slashed-through eye SVG icon, "Camera preview paused", and "Click to open the camera". Opening, live, and error states continue to render as before, including the sample fallback and Retry camera button. Added `.look-canvas-wrap`, `.look-preview-paused`, and `.look-preview-eyeoff` styles plus `look-editor.test.ts` covering the paused default, click-to-open, and error/retry flow.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 133 passed (server 54, web 79); `npm run build` — exit 0. Browser check on a scratch admin with `?demo=1`: the LookEditor started paused with the eye-off overlay and no live camera caption; clicking the overlay opened the synthetic demo camera and the caption changed to "Live camera — Demo camera (synthetic)". Vision confirmed the slashed-through eye icon and the paused/click hint.

### BUG-014 — Auto-snap photos setting and configurable snapshot countdown
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-29
- **Request:** "Add a setting to auto-snap photos, and override the number on the snapshot countdown (i.e. 5-4-3-2-1 or 3-2-1). Requirements should relax to reflect this state."
- **Repro / context:** The booth always waits for the guest to press the shutter button before starting the countdown, and `requirements.md` hard-codes a 3-second countdown. Admins need a way to let the booth take photos automatically and to choose a longer or shorter countdown sequence.
- **Acceptance criteria:**
  - Add an `autoSnap` boolean to the shared `BehaviorConfig` (default `false`) and expose a toggle in admin settings.
  - When `autoSnap` is enabled, the camera screen automatically starts the countdown and captures without requiring a shutter press; multi-photo collage templates capture each slot in sequence.
  - The snapshot countdown uses the configured `countdownSeconds` value (1–10), so setting 5 shows 5-4-3-2-1 and 3 shows 3-2-1, with one beep per displayed number and a shutter sound at capture.
  - Update `requirements.md` (and README) to relax the fixed 3-second countdown requirement and document the auto-snap setting.
  - Tests cover the auto-snap setting and countdown override; verification gates pass.
- **Resolution:** Added `autoSnap: boolean` to the shared `BehaviorConfig` (default `false`) and an "Auto-snap photos" toggle in the admin Guest Features card. When enabled, `CameraScreen` automatically starts the countdown once the camera is ready and, for collage templates, starts the next countdown after each capture until every slot is filled; the shutter button is disabled while auto-snapping. The snapshot countdown already reads `behavior.countdownSeconds`; relabeled the admin control to "Snapshot countdown (seconds)" with a 5 → 5-4-3-2-1 hint. Relaxed `requirements.md` and `README.md` to describe a configurable countdown (default 3) and the auto-snap setting. Added tests for the admin toggle/countdown save path and `CameraScreen` auto-snap with a 5-4-3-2-1 countdown plus a manual 3-2-1 countdown.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 130 passed (server 54, web 76); `npm run build` — exit 0. Browser check on a scratch admin: the "Auto-snap photos" toggle and "Snapshot countdown (seconds)" input are present; toggling auto-snap persisted `behavior.autoSnap: true`, and setting the countdown to 5 persisted `behavior.countdownSeconds: 5`.

### BUG-015 — Tabbed admin settings layout
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "The admin settings should be tabbed. Menu rows should be 1. Choose event (manage). 2. Edit Event: [ Attract Screen ] [ Guest Features ] [ View Photos ] [ Export Settings ]. 3. Global settings: [ Camera ] [ Server ] [ Admin access ]"
- **Repro / context:** The admin page currently stacks all cards in one long scroll. Admins have to scroll past event layout, previews, photo library, integrations, guest features, camera, server, and admin controls to find what they need. The requested structure groups the page into three clear rows: event chooser/manager, event-specific tabs, and global settings tabs.
- **Acceptance criteria:**
  - Admin settings are organized into three menu rows: (1) Choose event / manage, (2) Edit Event tabs, (3) Global settings tabs.
  - Edit Event row has tabs: Attract Screen, Guest Features, View Photos, Export Settings.
  - Global settings row has tabs: Camera, Server, Admin access.
  - Existing controls remain reachable and functional under the appropriate tab.
  - Tests cover tab navigation and the presence of the three rows/tabs; verification gates pass.
- **Resolution:** Reworked `AdminScreen.tsx` into three `.admin-row` sections: (1) **Choose event** with the event selector and Manage button, (2) **Edit Event** with `.admin-tabs` for **Attract Screen** (Preview + Event Layout cards), **Guest Features** (guest options, photo collages, background replacement), **View Photos** (Photo Library), and **Export Settings** (Integrations), and (3) **Global settings** with `.admin-tabs` for **Camera** (camera source, mirror, default color filter, and the Look editor), **Server**, and **Admin access**. Added `.admin-row` styles and updated `admin-screen.test.ts` to click through the tabs and verify the content. Updated README and requirements to document the tabbed layout.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 133 passed (server 54, web 79); `npm run build` — exit 0. Browser check on a scratch admin: the three rows rendered with headings Choose event, Edit Event, Global settings; the Edit Event tabs switched between Preview/Event Layout, Photo Library, Integrations, and Guest Features; the Global settings tabs switched between Camera, Server, and Admin access; the Look editor appears under Camera and not under Guest Features.

### BUG-016 — Photo Templates tab and active Sticker Packs
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Let's pull "Photo collages" from "Guest Features" to a new tab inside edit event "Photo Templates" and also create a sister feature for enabling active "Sticker Packs" for the event."
- **Repro / context:** Photo collages currently live under Guest Features. The requested Edit Event tabs are Attract Screen, Guest Features, Photo Templates, View Photos, Export Settings. Sticker packs are already part of theme packs (`theme.stickers`), but there is no event-level setting to enable/disable active sticker packs.
- **Acceptance criteria:**
  - Edit Event gains a **Photo Templates** tab containing the photo-collage controls.
  - Photo collages are removed from Guest Features.
  - A sister **Sticker Packs** section/tab lets admins enable/disable sticker packs for the event.
  - Sticker pack selection is stored in the event config (shared contract), with defaults that preserve existing behaviour.
  - Tests cover the new tab and sticker-pack toggles; verification gates pass.
- **Resolution:** Added a **Photo Templates** tab to Edit Event (between Guest Features and View Photos) and moved the Photo collages subsection out of Guest Features into that tab. Added a sister **Sticker Packs** subsection that lists sticker packs and toggles them per event via `stickerPacks.activePackIds` in the shared `AppConfig` contract. Semantics: omitted/undefined means all packs available (preserves existing behaviour); an explicit empty array disables all packs. The admin screen loads sticker packs via `/api/stickers`, persists changes through `saveConfig`, and the guest EditorScreen filters the sticker tray to the event's active packs. Updated tests, README, and requirements.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 134 passed (server 54, web 80); `npm run build` — exit 0. Browser check on a scratch admin: Edit Event tabs are Attract Screen, Guest Features, Photo Templates, View Photos, Export Settings; Guest Features no longer shows Photo collages; Photo Templates shows Photo collages and Sticker Packs with toggles for Birthday, Christmas, Easter, Graduation, Halloween, Party, and Wedding. Disabling Party persisted `stickerPacks.activePackIds` without `party`; re-enabling restored the full explicit list.

### BUG-017 — Attract theme colors and labels
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "The primary color and accent color don't change anything for the attract theme. Maybe call the colors Button Color, Text Color, and Highlight Color?"
- **Repro / context:** The Event Layout card exposes Primary color and Accent color. Changing them does not visibly affect the attract screen/theme. The user wants the colors to actually drive the attract theme and suggests clearer labels: Button Color, Text Color, and Highlight Color.
- **Acceptance criteria:**
  - Theme colors are wired into the attract screen/theme so changing them visibly updates the attract UI.
  - Admin labels use Button Color, Text Color, and Highlight Color (mapped to the existing theme fields sensibly).
  - Preview reflects the changes live.
  - Tests cover the color mapping and labels; verification gates pass.
- **Resolution:** Added a `text` field to the shared `ThemeConfig` (default `#f8fafc`) and wired the three colors into the attract theme: `primary` = Button Color (tap-hint background), `accent` = Highlight Color (tap-hint border and phone-QR button border), and `text` = Text Color (attract title, tap hint, and phone-QR button text). Renamed the admin labels to **Button Color**, **Text Color**, and **Highlight Color** in a three-column color grid. The attract preview now applies the draft colors live, and the saved attract screen applies them via the config props; `App.tsx` also re-applies `--primary`, `--accent`, and `--theme-text` whenever config changes. Updated tests, README, and requirements.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 137 passed (server 54, web 83); `npm run build` — exit 0. Browser check on a scratch admin: labels are Button Color / Text Color / Highlight Color; changing the inputs live-updated the attract preview to text `rgb(171, 205, 239)`, button `rgb(18, 52, 86)`, and highlight border `rgb(101, 67, 33)`. Blurring Text Color persisted `theme.primary=#123456`, `theme.text=#abcdef`, `theme.accent=#654321`; reloading the guest attract screen showed the same colors and root CSS variables.

### BUG-018 — Sticker drag selects background instead of sticker
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "There is a bug dragging stickers placed on the captured photo in my web browser. It is selecting the background image instead of the sticker which makes it very difficult to resize or rotate."
- **Repro / context:** On the photo editor screen, clicking/dragging a placed sticker selects the background image instead of the sticker, so the resize/rotate transformer targets the background.
- **Acceptance criteria:**
  - Clicking a sticker selects that sticker, not the background image.
  - Dragging a sticker moves the sticker; the transformer attaches to the sticker for resize/rotate.
  - Background image does not intercept sticker hits; clicking outside stickers deselects.
  - Tests cover sticker hit areas; verification gates pass.
- **Resolution:** Konva hit-tests `Image` nodes against the PNG alpha channel, so clicks on transparent pixels of a sticker fell through to the captured photo beneath and never reached the sticker Group. Fixed by (1) making the captured-photo `KonvaImage` `listening={false}` so it cannot intercept sticker clicks, and (2) adding a transparent `Rect` hit area covering each sticker's full bounding box inside the sticker `Group`. The photo click now falls through to the Stage and deselects; clicks anywhere inside a sticker (opaque or transparent) hit the sticker and drive the Transformer/drag. Added `editor-stickers.test.ts` covering the non-listening photo and full-box transparent hit rect.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 138 passed (server 54, web 84); `npm run build` — exit 0. Browser check in the demo editor: the photo `Image` reports `listening=false`; each sticker `Group` has an `Image` plus a transparent `Rect` hit area; clicking the background deselects the Transformer; clicking the transparent center of the Balloons sticker re-selects it (`Transformer.nodes()` contains the sticker Group).

### BUG-019 — Show event URL on QR code screen
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Add the url to the event on the QR code screen"
- **Repro / context:** The "Open On Your Phone" QR dialog shows the QR image but not the event URL as text.
- **Acceptance criteria:**
  - The QR dialog displays the event URL as visible text alongside the QR code.
  - The displayed URL matches the URL encoded in the QR code.
  - Tests cover the URL display; verification gates pass.
- **Resolution:** Added a visible `.phone-qr-url` paragraph beneath the QR image in `PhoneQrDialog`, showing the exact `url` passed to the dialog (the same URL encoded in the QR code). Styled it centered, high-contrast, wrapping long URLs, and selectable. Added test assertions for both the direct dialog and the configured-server-hostname attract flow.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 138 passed (server 54, web 84); `npm run build` — exit 0. Browser check on the demo attract screen: opening "Open On Your Phone" rendered the QR dialog with `http://localhost:8094/e/6nka3j` centered below the QR code, matching the image `alt` text and QR payload; vision confirmed the URL is clearly visible and readable.

### BUG-020 — Camera snapshot filters with Instagram-style effects
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-29
- **Request:** "Let's revise the color filters to just change the camera snapshots and let's add something akin to the top 10 instagram photo filter effects."
- **Repro / context:** The editor currently exposes a filter row (None, Vivid, B&W, Sepia, Cool, Warm, Retro, Noir). The user wants filters to apply only to captured camera snapshots, not the live camera preview, and to offer roughly ten Instagram-style filter effects.
- **Acceptance criteria:**
  - Filters apply only to captured snapshots; the live camera preview remains unfiltered.
  - Provide about 10 Instagram-style filter presets with distinct, recognizable looks.
  - Filter UI and processing reflect the new presets.
  - Tests cover the filter effects and snapshot-only application; verification gates pass.
- **Resolution:** Replaced the old 7-filter set with 10 Instagram-inspired presets (Clarendon, Gingham, Moon, Lark, Reyes, Juno, Slumber, Crema, Ludwig, Aden) plus None, implemented as pure per-pixel colour grading in `pipeline.ts`. Filters now apply only to the camera snapshot: legacy `composePhoto` filters the masked foreground before compositing over the replacement backdrop, and collage composition filters each raw photo inside its slot before drawing template background/frames. Added `filterForeground` + mask caching in `collage.ts`; App keeps `rawPhotos` and re-composes the collage when the guest changes the filter. The admin default colour filter now seeds the guest's initial filter. Live camera preview remains unfiltered (`filter: 'none'`).
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 143 passed (server 54, web 89); `npm run build` — exit 0. Browser checks: editor filter row shows `None, Clarendon, Gingham, Moon, Lark, Reyes, Juno, Slumber, Crema, Ludwig, Aden`. In collage mode, selecting Gingham changed the photo-slot centre pixel from `[70,55,32]` to `[120,101,74]` while the template-background pixel stayed `[188,183,159]`; Moon made the photo slot monochrome and other presets produced distinct slot colours with the background unchanged. Legacy editor with AI background replacement showed the Balloon Arch backdrop unchanged after switching to Gingham (the demo feed had no person mask, so the foreground-untouched path is covered by the `filterForeground` unit test).

### BUG-021 — Overhaul GitHub documentation (README, requirements, module glossary)
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-30
- **Request:** "Overhaul documentation on github for the photobooth product. We need clear documentation on what this project is (update README), an updated requirements.md to reflect the state of the project. This documentation should be appealing to market the software to strangers unfamiliar with this project and also be used as a portfolio for agentic coding. Let's define clear terms for each module and document them. Grill me (for this round, up to 40 questions) on any details around this product that need better clarity."
- **Repro / context:** README was developer-first; requirements.md mixed the original brief with later feature notes. The overhaul focuses on product positioning for hosts and self-hosted users, current-state requirements, and a module/term glossary. Agentic/portfolio framing was removed from GitHub docs per clarification.
- **Acceptance criteria:**
  - README is rewritten as a BoothStack product introduction for hosts and strangers: tagline, beta/security callout, headless demo preview, Docker quick start, guest/host function lists, server value, privacy bullets, docs index, and contributing/license/deployment links.
  - `requirements.md` is rewritten as a current-state V1 alignment doc using `REQ-n`, with separate Out of scope (V1) and Wishlist sections.
  - `docs/` defines terms and modules consistently: architecture, modules (frontend/backend lists), glossary, deployment, cameras, security, wishlist, development; a docs-maintenance rule keeps module lists current as interfaces change.
  - Screenshot placeholders under `docs/assets/` with clear filenames/alt text; the user can swap in real screenshots later.
  - `.gitignore` covers data, `.env*`, and database files; no user data/DB is tracked.
  - Documentation is accurate against the codebase and passes the project verification gates.
  - Clarification questions are answered before implementation.
- **Resolution:** Implemented. All clarification decisions below were approved; the docs overhaul is complete.
  - Primary reader is a **party host**; the product exists to maximize guest fun at home parties. The ideal setup is a host-provided iPad/tablet, camera, lighting, blank wall, and props. Agentic-coding/portfolio framing is **not** part of the GitHub docs.
  - Product status is **beta**: users assume their own risk. There is **no real authentication** and no security hardening yet; document this prominently.
  - Stretch goals: **forward-auth user authentication** (e.g. reverse-proxy forward auth) and **SQLite persistence**.
  - Docs structure: **README = product introduction + getting started**; deeper material goes under **`docs/`** (architecture, modules, glossary, deployment, security, roadmap, etc.).
  - Demo goal: package a **headless demo on GitHub** as the project introduction. Decouple server-backed features (sharing, saving, user/event state) from the browser client; clarify that those features are a function of serving through the host's Docker instance.
  - Data safety: ensure databases and user data never leak to GitHub; add explicit ignore patterns and document the rule.
  - Domain terms: **Event** = a party/occasion/configured booth instance; **Event Visitor** = one guest's run through the booth (replaces "guest session"); **Photo** = a stored capture.
  - Client term: **Booth Web App** for `apps/web`; do **not** use the "PWA" acronym in docs.
  - Server term: **Booth Server** for `apps/server`.
  - Naming: the word **booth** is favored and should appear in the product title/tagline candidates.
  - `requirements.md`: current-state **V1** requirements; a high-level overview and alignment document for the product goal. **No historical/original-brief appendix** — the evolution is not relevant; there are no users yet, so focus on the best V1.
  - Non-functional items are framed as a **wishlist** rather than V1 commitments: better user handling/authentication, SQLite persistence, security hardening, etc.
  - Documentation is split across multiple focused files under **`docs/`**; README stays short and points to them.
  - README keeps short **Contributing**, **License**, and **Deployment** sections linking to `CONTRIBUTING.md`, `LICENSE`, and `docs/deployment.md`.
  - Hero pitch: use the abstract tagline **"Self-host a free photobooth for your occasion with the devices you already own."** (correct spelling/hyphenation; no concrete living-room scene needed — the human can infer it).
  - Audience terms: standardize on **host** and **guests** in docs.
  - No-friction value: guests do not need to install an app; the Booth Web App runs on the host's tablet. A **serverless/headless iPad mode** is a big value add, but instructions are **TBD** — do not claim it is shipped yet. The Booth Server exists to add sharing (Immich/email), collaboration (phone QR code), and related server-backed features.
  - Screenshots: the user will supply them. Use **black-box placeholders** in the docs for now, with clear filenames/alt text so they can be dropped in later.
  - Product name: **BoothStack** (capital S). Repo slug remains `photobooth` for now; refactor file contents to BoothStack.
  - Positioning: free, self-hosted community project. **Non-commercial is framing of the expected users, not a license statement.** Key pitch: **"Run standalone on your device or host with multiple users allowing them to configure their own photobooth events."**
  - Docs layout approved: `docs/architecture.md`, `docs/modules.md`, `docs/glossary.md`, `docs/deployment.md`, `docs/security.md`, `docs/wishlist.md`, `docs/development.md`.
  - Terminology approved: **Visitor**, **Booth Web App**, **Booth Server**, **Shared contracts**, **Camera Effects**, **Stage** (configured camera scene: backdrop, cutout method, brightness/edge, effect defaults), **Backdrop** / **Backdrop replacement**, **Cutout** (AI cutout / chroma key), **Photo template** (collage is a feature of templates), **Background** = web UI/attract background, **Backdrop** = camera scene behind subject, **Theme pack**, **Sticker pack**, guest stages, and the **device/server/event settings ownership model**.
  - `requirements.md` IDs: **`REQ-1`, `REQ-2`, …** approved (common convention; avoid "FR" and "Feats").
  - README quick start: **headless demo first**, then Docker. Since the demo is TBD, show a clear “Demo preview (coming soon)” callout and put the working Docker quick start immediately after.
  - "What you need": **not** a detailed setup section. Use a simple statement that you can start a photobooth with what you have available. Include a clear **camera compatibility** statement and link to a camera setup doc.
  - Server value: include a short **“What the Booth Server adds”** box; optional server functions are useful.
  - BoothStack branding refactor scope: update **package names (`@photobooth/*` → `@boothstack/*`), root package name, and visible product strings** to BoothStack. Keep repo slug `photobooth`; defer GitHub repo rename until after review. Tracked separately as **BUG-023**.
  - Camera setup: dedicated **`docs/cameras.md`** linked from README. Include a single clear statement about connecting a USB camera, noting that USB camera support is best-effort in a web app and truly robust camera integration is out of scope unless a native iOS/Android client is built. Native mobile clients are out of scope (V1).
  - README sections approved: concise **Privacy & data** bullets linking to `docs/security.md`; **Guest functions** and **Host functions** bullet lists; **Wishlist** link; architecture diagram lives in `docs/architecture.md` (Mermaid), linked from README.
  - Wishlist/out-of-scope approved: Wishlist = forward-auth, SQLite persistence, admin accounts + per-admin isolation, server/browser decoupling + headless demo, security hardening. Out of scope (V1) = encryption at rest, multi-booth clustering, native iOS/Android clients, GitHub repo rename.
  - `docs/modules.md`: split into separate **frontend** and **backend** lists; keep them up to date as code/interfaces change to prevent messy interfaces and code smells.
  - Repo naming: keep the GitHub repo slug as `photobooth`; refactor file contents to the final product name once chosen.
  - Headless demo: runs an **example event** enabling most features without a real service; should run on **GitHub Pages** if feasible. Scope is the **guest experience** (attract, templates/collages, camera/countdown, filters, stickers, local download). A **fake read-only admin page** is a nice-to-have: show camera controls but disable event/export features.
  - Server/browser decoupling is tracked separately as **BUG-022**.
  - README/docs split approved. Keep **guest flow** and **host controls** as concise lists of functions/features rather than long prose; avoid wordiness.
  - Beta/security disclaimer: prominent callout near the top of README; detailed posture in `docs/security.md`.
  - Wishlist / future data model: **SQLite persistence** (not encryption at rest). Model **admin accounts** so each admin owns their events; passwords, API keys, and event configurations must be isolated between admins (no cross-admin sharing in admin pages). **Encryption at rest is explicitly overkill/out of scope** — assume anyone with direct database access can read everything; document this threat model.
- **Implementation:** Rewrote `README.md` and `requirements.md`; added `CONTRIBUTING.md`; created `docs/architecture.md`, `docs/modules.md` (separate Frontend and Backend lists), `docs/glossary.md`, `docs/deployment.md`, `docs/cameras.md`, `docs/security.md`, `docs/wishlist.md`, and `docs/development.md`; added seven black-box PNG placeholders under `docs/assets/`; added explicit `*.db`/`*.sqlite`/`*.sqlite3` ignore patterns to `.gitignore`; added the documentation-maintenance rule to `CONTRIBUTING.md`, `docs/development.md`, and `docs/modules.md`. No agentic/portfolio framing was added to GitHub docs. BoothStack branding refactor remains tracked separately as BUG-023.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 143 passed (server 54, web 89); `npm run build` — exit 0. Relative markdown links in README/requirements/CONTRIBUTING/docs all resolve (12 files checked). `git ls-files` shows only `.env.example` and `data/.gitkeep` as sensitive-path matches — no data, DB, or real env files tracked. Screenshot placeholders exist at `docs/assets/{hero,attract,template-picker,camera,editor,save-qr,admin}.png`.

### BUG-022 — Decouple server-backed features from Booth Web App for headless demo
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-30
- **Request:** "Headless is running an example event that enables most features without actually connecting to a real service. If it can run in github pages thats great." / "Yes this should just give you the guest experience. It would also be nice to show a fake read only admin page that shows camera control but disables event/export features." / "Yes add this to the work queue if it has yet to be covered."
- **Repro / context:** The Booth Web App currently fetches `/api/config`, `/api/event`, themes, stickers, collages, and photos from the Booth Server. A static/headless demo needs a bundled example event and optional capability layer so server-backed features (sharing, saving, event/admin state) degrade cleanly.
- **Acceptance criteria:**
  - Booth Web App can run an **example event** without a Booth Server, using bundled demo data and assets.
  - Server-backed features (sharing, saving, event/admin state) are optional and degrade cleanly when absent.
  - Headless demo covers the guest experience: attract, template/collage selection, camera/countdown, filters, stickers, and local download.
  - Read-only admin demo page shows camera controls but disables event/export features (nice-to-have).
  - Static build can run on GitHub Pages if feasible.
  - Docs explain that sharing/email/Immich/QR collaboration and event storage require the Booth Server.
- **Resolution:** Added a bundled demo API (`apps/web/src/lib/api/demo.ts`, `types.ts`, `demo-mode.ts`) and made `apps/web/src/lib/api.ts` a facade that selects the real or demo implementation and exposes `api.capabilities` (`server`, `storage`, `sharing`, `adminWrites`). The demo Event serves bundled data and SVG assets from `apps/web/public/demo/`, forces the synthetic demo camera, and supports the full guest flow (Attract, Photo templates, 3-photo collage, Camera Effects, stickers, Backdrop, local download). Server-backed features degrade cleanly: the Attract screen hides the Open On Your Phone QR button, the Save screen hides email and skips upload/Immich export, and the admin page renders read-only (banner, disabled event select/Manage, disabled event and global fieldsets) while keeping camera controls visible. Added `npm run build:demo` (`vite build --mode demo`, relative base and manifest/index URLs, service worker skipped) and `.github/workflows/demo-pages.yml` to deploy the static build to GitHub Pages when Pages uses GitHub Actions. Updated README, `requirements.md` (REQ-14), `docs/architecture.md`, `docs/deployment.md`, `docs/development.md`, `docs/modules.md`, `docs/glossary.md`, and `docs/wishlist.md`; added `apps/web/test/demo-api.test.ts` plus read-only admin and QR-preview tests.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 149 passed (server 54, web 95); `npm run build` — exit 0; `npm run build:demo` — exit 0 (116 modules, relative `./assets` paths in `dist/index.html`). Served the built demo statically and tested in a browser: guest flow completed through a 3-photo collage (assets fetched, save preview 1200×675 JPEG, download enabled, no email input); read-only admin banner shown, both readonly fieldsets disabled, event select and Manage disabled, QR hint hidden in the preview. Relative markdown links (69 across 19 files) resolve; tracked sensitive-path matches remain only `.env.example` and `data/.gitkeep`.

### BUG-023 — BoothStack branding refactor (packages + visible strings)
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-30
- **Request:** Product name is **BoothStack**. Update package names (`@photobooth/server`, `@photobooth/web`, `@photobooth/shared` → `@boothstack/*`), root package name, and visible product strings to BoothStack. Keep the GitHub repo slug `photobooth` for now; defer repo rename until after review.
- **Repro / context:** Docs overhaul uses the BoothStack name; code/package names still say photobooth. This is a contained branding pass, separate from docs.
- **Acceptance criteria:**
  - Workspace package names and imports use `@boothstack/*`; root package name updated.
  - Visible product strings/UI titles/manifest references say BoothStack.
  - Repo slug remains `photobooth`; no directory/repo rename in this task.
  - Verification gates pass (`npm run typecheck`, `npm run test`, `npm run build`).
- **Resolution:** Renamed the root package to `boothstack` and the workspaces to `@boothstack/server`, `@boothstack/web`, and `@boothstack/shared`; updated every import, workspace dependency, and `package-lock.json`. Updated visible product strings to BoothStack: default Event title, default email subject, SMTP from/subject/filename defaults, Immich device ID, server startup/error logs and fallback HTML headings, web fallback title and Booth Server error heading, download filename and alt text, `index.html` title, manifest name/short_name/description, service-worker cache name, Docker Compose service/container names, and the asset-generator docstring. Updated server/web tests for the new default title. The GitHub repo slug `photobooth` and existing internal keys (admin sessionStorage key, temp-dir prefixes) were left unchanged.
- **Verified:** Rebuilt shared contracts (`npm run build -w packages/shared`) so tests use the updated default title; `npm run typecheck` — exit 0; `npm run test` — 149 passed (server 54, web 95); `npm run build` — exit 0; `npm run build:demo` — exit 0. `apps/web/dist/index.html` title is `BoothStack`; no `@photobooth` references remain under `apps/`, `packages/`, or `package-lock.json` (only historical queue text mentions the old names).

### BUG-024 — Theme backdrops refactor, sticker consolidation, and Party demo bundle
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-31
- **Request:** Refactor `themes/<theme>/backgrounds` to `themes/<theme>/backdrops` in code and with all sample assets. Copy the Party theme and sticker pack for the demo. Refactor the two sticker directories: either fold stickers into themes or keep themes decoupled and merge stickers. Goal: preserve every sticker currently in the repo without duplication, keeping the newest copy per filename.
- **Repro / context:** Theme packs use `backgrounds/` folders, manifest `backgrounds` keys, `ThemePack.backgrounds`, and collage `background` objects while the product term is Backdrop. The repo has both `themes/<theme>/stickers/` and top-level `stickers/<pack>/`; all 57 theme sticker files are duplicated identically in `stickers/`, and `stickers/` also has 12 unique legacy stickers (`classic` pack and older `party` pack) that are currently hidden by the themed-sticker precedence in `ContentCatalog.stickerPacks()`. The headless demo uses placeholder SVG assets instead of the real Party theme/sticker pack.
- **Acceptance criteria:**
  - Every sample theme uses `themes/<theme>/backdrops/`; no `themes/<theme>/backgrounds/` directories remain. Theme manifests, collage templates, shared contracts, server catalog, web app, tests, and docs use `backdrops`/`backdrop` for theme-pack assets (legacy flat `backgrounds/` fallback and `BackgroundItem` API remain).
  - Sticker architecture is unified: themes are decoupled from stickers; `stickers/<pack>/` is the single canonical sticker directory; no duplicate sticker files remain; all 69 currently unique sticker files are preserved, keeping the newest copy when filenames collide within a pack.
  - `apps/web/public/demo/` contains copies of the Party theme (backdrops, frames, collages, manifest) and the Party sticker pack; the demo Event uses the Party theme/collages/backdrops/frames and Party sticker pack instead of placeholder demo SVGs; old placeholder demo assets are removed.
  - Verification gates pass: `npm run typecheck`, `npm run test`, `npm run build`, `npm run build:demo`; demo build still works with relative URLs for GitHub Pages.
  - Documentation (`docs/theme-packs.md`, `docs/glossary.md`, `docs/modules.md`, `docs/development.md`, `docs/deployment.md`, `docs/architecture.md`, README/requirements where relevant) is updated to match the new schema and sticker layout.
- **Resolution:** Renamed all 7 sample theme asset directories from `themes/<theme>/backgrounds/` to `themes/<theme>/backdrops/` with `git mv`, rewrote all 7 `theme.json` manifests (`backdrops` key, `backdrops/…` paths, removed `stickers`), and rewrote all 35 collage JSON files (`backdrop` key and `backdrops/…` paths). Updated shared contracts (`CollageBackdrop`, `CollageTemplate.backdrop`, `ThemePack.backdrops`, removed `ThemePack.stickers`, validation messages), the server catalog (`Manifest.backdrops`, backdrop resolution, top-level sticker packs), the web app (`template.backdrop`, demo API data, collage/editor code, admin copy), tests, and docs. Chose the decoupled option for stickers: kept `stickers/<pack>/` as the single canonical sticker store, removed all `themes/<theme>/stickers/` directories, and made `ContentCatalog.stickerPacks()` read top-level packs unconditionally. Copied the full Party theme (manifest, `backdrops/`, `frames/`, `collages/`) and Party sticker pack (15 PNGs) into `apps/web/public/demo/`, rewired `demo.ts` to those assets, and removed the old placeholder demo SVGs.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 149 passed (server 54, web 95); `npm run build` — exit 0; `npm run build:demo` — exit 0. Sticker audit against `HEAD`: all 57 theme sticker files are present under `stickers/<pack>/`; all 69 top-level sticker files preserved; no theme `stickers/` or `backgrounds/` directories remain. Theme JSON validation found no old `backgrounds`/`stickers` keys or `backgrounds/` paths in any of the 7 manifests or 35 collages; demo copies match `themes/party` and `stickers/party` exactly. Browser check of the built headless demo: the template picker listed all 5 Party templates, all Party backdrop/frame images loaded (`naturalWidth` 1200/1800), and the editor rendered the 15 Party stickers (`naturalWidth` 512). Note: `themes/christmas` already referenced two missing landscape assets (`christmas-collage-base-landscape.png`, `frames/christmas-landscape-3.png`) before this change; that pre-existing gap is unchanged.

### BUG-025 — Auto-detect real camera for headless demo
- **Status:** done
- **Priority:** P1
- **Reported:** 2026-12-31
- **Request:** "Let's make an auto detect that allows a real camera to be used in the frontend if the browser allows it. Specifically, the github pages demo should be able to take a real photo and apply effects/stickers to it."
- **Repro / context:** The headless demo forces the synthetic camera in `apps/web/src/lib/camera.ts` (`isDemoMode()` is true for the demo build and `openCamera()` always calls `demoSource.open()`). On GitHub Pages a browser with camera permission therefore cannot capture a real photo, even though the editor, Camera Effects, and sticker pipeline already work on any captured canvas.
- **Acceptance criteria:**
  - In the headless demo (`?demo=event`, `?headless=1`, and the static demo build), `openCamera()` tries the real browser camera first via `getUserMedia`; when permission is granted and a device exists, the real camera stream is used.
  - If the browser denies permission, exposes no camera, or the context is insecure, the headless demo falls back to the synthetic demo camera so the guest flow still works.
  - Explicit synthetic modes (`?demo=1`, `?demo=green`) still force the synthetic camera; the normal Booth Server app continues to use the real camera without changing behavior.
  - The demo's placeholder `demo` device id does not prevent real camera selection; real camera id/label flow through capture and Save.
  - A real photo captured in the headless demo can be edited with Camera Effects and stickers and downloaded.
  - `listCameras()` in the headless demo returns real cameras when exposed and the synthetic demo camera otherwise.
  - Tests cover auto-selection, fallback, explicit synthetic mode, and camera listing; verification gates pass; docs describe the new behavior.
- **Resolution:** Updated `apps/web/src/lib/camera.ts` with `isSyntheticDemoForced()` (only non-`event` `?demo=` values force synthetic), `usesAutoCamera()` (headless demo without a forced synthetic query), and `realPreferredDeviceId()` (ignores the demo placeholder id). `openCamera()` now tries `webcamSource.open()` first in the headless demo and catches failures to fall back to `demoSource.open()`, logging a warning; the normal Booth Server app still uses the real camera directly and `?demo=1` / `?demo=green` still force the synthetic camera. `listCameras()` in the headless demo enumerates real browser cameras and returns the synthetic demo camera only when none are exposed; the demo build's `?demo=event` / `?headless=1` paths use the same auto behavior. Added `apps/web/test/camera.test.ts` (9 tests) for mode detection, real-camera selection, permission-denied fallback, explicit synthetic mode, normal-app behavior, and camera listing. Updated `README.md`, `docs/architecture.md`, `docs/cameras.md`, `docs/glossary.md`, `docs/modules.md`, `docs/development.md`, and `docs/deployment.md` to describe the behavior. Also refreshed the queue summary table for BUG-022/023 (done) and added BUG-024/025 rows.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 158 passed (server 54, web 104, including the 9 new camera tests); `npm run build` — exit 0; `npm run build:demo` — exit 0. Browser verification of the built headless demo (`python3 -m http.server 4182 --directory apps/web/dist`, `http://localhost:4182/?demo=event`): with camera permission granted, the camera screen opened the real `MacBook Pro Camera (0000:0001)` stream (`video.srcObject` live, 1920×1080) rather than the synthetic camera; that environment's physical camera frames were black, so a simulated real-camera `getUserMedia` canvas stream labeled `Simulated Real Camera` was used to complete the visible end-to-end flow. The headless demo picked up the simulated real camera, captured a photo, opened the editor with 10 Camera Effects and 15 Party stickers, changed the canvas after selecting Clarendon and adding the Balloons sticker, and the Save screen's Download produced `boothstack-demo-<uuid>-1.jpg` containing the captured photo, filter, sticker, and Party frame. A separate reload with `getUserMedia` rejecting `NotAllowedError` fell back to the synthetic demo camera: the camera screen showed a live synthetic stream with ~91% chroma-green pixels and no error, confirming the fallback path.

### BUG-026 — Code health: glossary terminology, dead code, and required-feature tests
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-31
- **Request:** Spend some time refactoring the code to ensure we are using the terms in `docs/glossary.md` in code. Also check for redundant or dead code. Ensure functionality is maintained with working tests, especially testing program required features.
- **Repro / context:** Live code still uses legacy camera-scene `background`/`BackgroundMode` names, `FilterId`/`FILTERS`, `CollageTemplate`/`collage` config names, `LookEditor`, and `BoothStage`/`stage` for guest flow. An abandoned alternate architecture remains under `apps/web/src/components/camera/`, `components/shared/BackgroundChips.tsx`, and `apps/web/src/hooks/`, plus unused `live-preview.ts`, `look.ts`, `look-sample.ts`, `photo-cache.ts`, `stickers.ts`, and `lib/booth.ts`. Docs/modules still list these dead modules. Required-feature coverage needs a focused check and tests for Backdrop/Cutout selection and config migration.
- **Acceptance criteria:**
  - Camera-scene code uses Backdrop, Cutout, Camera Effects, Photo template, Guest stages, and Stage per the glossary; legacy `BackgroundItem`, `/api/backgrounds`, and flat `backgrounds/` fallback remain where the glossary allows them.
  - Dead frontend modules/hooks/components are removed; unused exports/imports and redundant helper logic are cleaned up.
  - Config/state shapes renamed for glossary terms load existing legacy config/state files through migration.
  - Docs (`docs/modules.md`, `docs/glossary.md`, architecture/development/theme-pack references) match live modules and routes.
  - Tests are updated and expanded for required features (Backdrop/Cutout selection, config migration, Stage editor, Photo templates, Camera Effects, headless demo); `npm run typecheck`, `npm run test`, `npm run build`, and `npm run build:demo` pass.
- **Resolution:** Adopted glossary terminology across shared contracts, Booth Server, Booth Web App, content packs, tests, and docs. Renamed shared config/contract fields (`CutoutMode`, `cameraEffectsEnabled`, `backdropChangeAllowed`, `defaultCutoutMode`, `defaultBackdropId`, `defaultCameraEffect`, `PhotoTemplateConfig`, `PhotoTemplate`, `photoTemplates`, `PhotoTemplateBackdrop`/`PhotoTemplateSlot`/`PhotoTemplateForeground`, `validatePhotoTemplate`) and web terms (`CameraEffectId`, `CAMERA_EFFECTS`, `GuestStage`, `StageEditor`, `PhotoTemplatePreview`, `ActiveBackdropPreview`, `lib/backdrop.ts`, `lib/photo-template.ts`, CSS classes). Added legacy config migration in `apps/server/src/modules/config.ts` plus camera state normalization so existing event files keep loading. Renamed theme-pack manifest key `collages` to `photoTemplates` with legacy fallback and moved theme template folders from `collages/` to `photo-templates/` (all sample themes and the Party demo bundle); kept legacy `/api/collages` as a route alias and glossary-approved legacy `backgrounds/` fallback, `BackgroundItem`, and `/api/backgrounds`. Deleted 20 dead frontend files (abandoned camera components, shared chips, all hooks, and unused libs), removed duplicate editor image/mask caches, and cleaned unused imports/parameters. Updated `docs/modules.md`, `docs/glossary.md`, `docs/theme-packs.md`, `docs/architecture.md`, `docs/deployment.md`, `docs/development.md`, and `README.md`. Added required-feature tests for Backdrop/Cutout selection, legacy config migration, visitor-scoped Event switching in the admin UI, and SaveScreen email delivery/validation.
- **Verified:** `npm run typecheck` — exit 0; `npm run test` — 169 passed (server 55, web 114 across 15 test files); `npm run build` — exit 0; `npm run build:demo` — exit 0.

### BUG-027 — Presubmit Google Style check for changes over 100 lines
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-31
- **Request:** Adjust the Google TypeScript Style refactor request into a presubmit requirement: any change over 100 lines must check consistency with the open Google Style Guide (`https://google.github.io/styleguide/`, TypeScript guide at `https://google.github.io/styleguide/tsguide.html`).
- **Repro / context:** The repo has no lint/presubmit tooling; verification gates are manual (`typecheck`, `test`, `build`) and the milestone commit helper commits any working tree. Large changes can drift from the Google TypeScript Style Guide without a gate.
- **Acceptance criteria:**
  - The presubmit check triggers for diffs over 100 changed lines (added + removed), defaulting to working-tree changes against `HEAD` and accepting a base ref for CI.
  - For over-threshold changes, changed TS/TSX lines are checked for Google TypeScript Style rules: no `var`, no default exports except the Vite config, no `any`, no `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`, strict equality (`==`/`!=` only against `null`), no function expressions, no Array/Object constructors, `switch` default clause, no `const enum`, no `#private` identifiers, no `require()` imports, no `debugger`/`eval`/`Function`, simple `Array<T>` syntax, single-quoted strings, explicit return types and JSDoc for exported declarations.
  - The check is available as `npm run presubmit`, is enforced by `scripts/commit-milestone.mjs`, and runs in a GitHub Actions `pull_request` workflow.
  - `AGENTS.md`, `CONTRIBUTING.md`, `docs/development.md`, and the pull request template state the presubmit rule and threshold.
- **Resolution:** Added `scripts/presubmit-style.mjs`, which counts added + removed lines from the working tree against `HEAD` (including untracked files) or a `--base <git-ref>` range, and when the diff exceeds 100 changed lines runs Google TypeScript Style checks on the changed TS/TSX lines. Added `npm run presubmit`, wired the check into `scripts/commit-milestone.mjs` before staging, and added `.github/workflows/presubmit.yml` to run the presubmit check plus `typecheck`, `test`, and `build` on pull requests. Documented the threshold and manual review requirement in `AGENTS.md`, `CONTRIBUTING.md`, `docs/development.md`, and `.github/pull_request_template.md`. Kept the original refactor request as a presubmit gate rather than doing a repo-wide style rewrite.
- **Verified:**
  - `npm run presubmit` — 672 changed lines; Google TypeScript Style consistency check passed (no TS/TSX files changed in this docs/tooling change).
  - `npm run typecheck` — exit 0 (shared, server, web).
  - `npm run test` — 169 passed (server 55, web 114 across 15 test files).
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded).
  - Manual fixture check: a temporary TS file with `var`, `any`, a default export, loose equality, a function expression, `new Array`, a `switch` without `default`, and `export let` reported violations; documented exports and complex `Array<{...}>` types passed; the temporary file was removed.

### BUG-028 — Refactor code to follow Google TypeScript Style Guide
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-31
- **Request:** Refactor the codebase to follow the Google TypeScript Style Guide (`https://google.github.io/styleguide/tsguide.html`), not only gate future changes.
- **Repro / context:** BUG-027 added a presubmit gate for changes over 100 lines but deliberately skipped a repo-wide rewrite. A whole-tree presubmit scan reported 94 violations: missing JSDoc on exported declarations, missing explicit return types on exported React components, a `switch` without `default`, and a top-level arrow helper in a test. `tsc --isolatedDeclarations` also reported 14 errors in `apps/web` (component return types, the `api` facade type, and the Vite config default export).
- **Acceptance criteria:**
  - Every exported declaration has JSDoc and exported functions have explicit return types.
  - Every `switch` has a `default` clause; object-literal aliases use interfaces; loose equality, function expressions, `Array`/`Object` constructors, and non-single-quoted strings are eliminated.
  - `apps/web` passes `--isolatedDeclarations`.
  - Existing behavior and tests remain unchanged; presubmit, typecheck, test, and build pass.
- **Resolution:** Added JSDoc to 80 exported declarations across `packages/shared`, `apps/server`, and `apps/web` (including the first exports hidden by file-level comments), added explicit `ReactElement`/`ReactElement | null` return types to `App` and all exported screen components, and added `default: return null;` to the guest-stage switch in `App.tsx`. Converted `SaveState` and `MaskLike` object aliases to interfaces, replaced `Ev` with a top-level `EventSummary` interface in the server test, and converted the `baseBehavior` arrow helper to a function declaration with an explicit `BehaviorConfig` return type. Annotated the combined `api` facade with its contract type, typed the Vite config const with `UserConfigFnObject`, and replaced single-line block comments with `//` comments. No runtime behavior changed.
- **Verified:**
  - `npm run presubmit` — 198 changed lines; Google TypeScript Style consistency check passed.
  - `npm run typecheck` — exit 0 (shared, server, web).
  - `npm run test` — 169 passed (server 55, web 114 across 15 test files).
  - `npm run build` — exit 0 (shared, server, web; Vite build succeeded).
  - `tsc --noEmit --declaration --isolatedDeclarations` — exit 0 for shared, server, and web.
  - Whole-tree presubmit scan (`--base 4b825dc642cb6eb9a060e54bf8d69288fbee4904 --threshold 0`) — passed; export audit reports 0 missing JSDoc and 0 missing return types.

### BUG-029 — Docker deployment publishing to ghcr.io/cas153/photobooth:latest
- **Status:** done
- **Priority:** P2
- **Reported:** 2026-12-31
- **Request:** Begin setting up a Docker deployment so the image can be loaded with `ghcr.io/cas153/photobooth:latest`.
- **Repro / context:** The repo has a `Dockerfile` and local-build `docker-compose.yml`, but no workflow publishes the image to GitHub Container Registry. The `Dockerfile` also copies `backgrounds/` and `stickers/` without `themes/`, and the compose file does not mount `themes/`.
- **Acceptance criteria:**
  - A GitHub Actions workflow builds the image and publishes `ghcr.io/cas153/photobooth:latest` on pushes to `main`, with version tags for `v*` tags and non-pushing builds for pull requests.
  - The workflow uses `GITHUB_TOKEN` with `packages: write`, Docker Buildx, and GitHub Actions cache.
  - The image includes `themes/` alongside `backgrounds/` and `stickers/`.
  - `docker-compose.yml` pulls `ghcr.io/cas153/photobooth:latest` and mounts `./themes`.
  - Deployment docs and README explain pulling/running the published image and the GHCR workflow.
- **Resolution:** Added `.github/workflows/docker.yml` to build the image with QEMU + Docker Buildx and publish a multi-arch manifest (`linux/amd64`, `linux/arm64`) for `ghcr.io/cas153/photobooth:latest` on pushes to `main`, `v*` tag builds, and build-only pull requests; the workflow uses `GITHUB_TOKEN` with `packages: write` and GitHub Actions build cache. Updated `Dockerfile` to copy `themes/` into the runtime image (and removed the nonexistent `backgrounds/` copy that broke the build). Updated `docker-compose.yml` to pull `ghcr.io/cas153/photobooth:latest` and mount `./themes`. Documented the GHCR workflow, image pull, and update flow in `docs/deployment.md` and `README.md`.
- **Verified:**
  - GitHub Actions run `Build and publish Docker image` on `9380285` — completed success; published multi-arch `ghcr.io/cas153/photobooth:latest`.
  - `docker pull ghcr.io/cas153/photobooth:latest` — succeeded on this arm64 host (Digest `sha256:bd86f0578fa284ebed160c4928b0328e7b4cc3094782e54cd6e941c351af50ce`).
  - Container smoke test from GHCR image: `GET /api/health` returned `{"ok":true,...}`; `GET /api/themes` returned 7 theme packs (`birthday`, `christmas`, `easter`, `graduation`, `halloween`, `party`, `wedding`).
  - Local `docker build -t boothstack-test:local .` — exit 0; image includes `stickers/` and `themes/`.
  - `docker compose --project-directory <scratch> -f docker-compose.yml config` — exit 0; Compose YAML valid. (The repo-root `.env` currently fails Compose parsing at line 19 with an unexpected `*` character; use a valid `.env` before running `docker compose up`.)
  - `npm run typecheck` — exit 0; `npm run test` — 169 passed (server 55, web 114); `npm run build` — exit 0.
  - Workflow YAML parsed successfully with PyYAML.


