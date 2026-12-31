# ADR 0001 — Tech stack: web-first PWA + Node/Fastify backend

> **Terminology note (2026-12-30):** The product is now **BoothStack**, and the browser app is called the **Booth Web App**. “PWA” is avoided in user-facing docs; the original decision text below is kept as written.

Date: 2026-12-27
Status: Accepted

## Context

The booth runs on a touch-screen tablet (iPad or Android), keyboardless, at home
parties. It must be cross-platform, deployable via Docker, and reuse open-source
solutions for image processing rather than reinventing them.

## Decision

**Frontend: React 19 + TypeScript + Vite, shipped as an installable PWA.**

- A PWA installs to the iPad/Android home screen, runs fullscreen (kiosk-like),
  and gets the same `getUserMedia` camera APIs on both platforms. Safari on
  iPadOS and Chromium on Android both support UVC external cameras, so one code
  base covers tablet-integrated and USB webcams (including Sony cameras in USB
  streaming mode — see ADR 0002).
- Native wrappers (Capacitor, React Native, Electron) add packaging burden and
  camera-permission friction without enabling anything the web platform lacks
  for this scope. They remain an option later if app-store distribution is ever
  required.
- `vite-plugin-pwa` provides the manifest + service worker for offline kiosk use.

**Sticker canvas: Konva via `react-konva`.**

- Konva's `Transformer` gives drag / scale / rotate with first-class touch
  support (pinch + two-finger rotate) out of the box — exactly the required
  sticker interaction. It is the established open-source choice for canvas
  sticker editors (official "Canvas Sticker" sandbox).

**Image processing: browser canvas, no heavy deps.**

- Artistic color filters use the Canvas2D `ctx.filter` pipeline (CSS filter
  syntax) plus small pixel-level helpers — supported in both iPadOS Safari and
  Chromium, zero dependencies.
- Chroma-key background replacement is a dependency-free pixel loop over
  `ImageData` (tolerance + edge softness + spill suppression), unit-testable in
  plain Node.
- Optional AI background replacement uses **MediaPipe Selfie Segmenter**
  (`@mediapipe/tasks-vision`, Apache-2.0), which runs on-device in the browser
  in real time — the "ideal" background-model path from the requirements. It is
  loaded lazily and degrades gracefully to chroma key / no replacement.
  (See ADR 0003.)

**Backend: Node.js 22 + Fastify 5 + TypeScript.**

- One small service serves the built SPA, the REST API, and the static
  `backgrounds/`, `stickers/`, and `photos/` trees. Filesystem + JSON storage
  (`data/config.json`, `data/email-queue.json`) matches the requirement that the
  email→photo mapping live "in a json file on device", and keeps Docker volumes
  simple.
- Fastify over Express: typed routes, built-in multipart support
  (`@fastify/multipart`), static serving (`@fastify/static`), fast startup for
  kiosk boots.

**Monorepo: npm workspaces** (`apps/web`, `apps/server`, `packages/shared`).
`packages/shared` holds the frozen contract types (config schema, API shapes)
so frontend and backend cannot drift — the single-writer-contracts idea from
`agent-design.md`, scaled down for a solo build.

## Alternatives considered

- **Next.js/SSR** — unnecessary server rendering for a LAN kiosk; adds runtime.
- **Flutter/React Native** — good camera support but heavier iteration loop,
  two toolchains for a tablet-only kiosk, and Docker deployment is awkward.
- **fabric.js instead of Konva** — capable, but Konva's React bindings and
  Transformer touch ergonomics are the better fit and more widely used for
  sticker editors.
- **Python/FastAPI backend** — equally fine, but one language across the stack
  (shared contract types) wins for a small team/agent roster.

## Consequences

- Kiosk hardening (fully-screen PWA, guided access, camera permission prompts)
  is documented in the README rather than solved in code.
- Everything image-related runs client-side; the backend never needs GPU or
  native image libs, which keeps the Docker image small (`node:22-alpine`).