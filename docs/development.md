# Development

## Requirements

- Node.js ≥ 22
- npm (the repo uses npm workspaces)

## Setup

```bash
npm install
npm run dev
```

- Booth Server dev process: `http://localhost:8080`
- Booth Web App dev server: `http://localhost:5173`

- `http://localhost:5173/?demo=event` — headless demo Event (bundled data, no Booth Server); run `npm run dev:web` after building shared contracts once, or use `npm run build:demo && npm run preview -w apps/web`.
- `http://localhost:5173/?demo=1` — synthetic camera against a running Booth Server; use `?demo=green` for a chroma-green test scene.

If your npm blocks package install scripts, approve the binaries the repo already allows (`esbuild`, `fsevents`):

```bash
npm install-scripts approve esbuild fsevents
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Runs the Booth Server and Booth Web App dev servers together. |
| `npm run dev:server` | Runs only the Booth Server. |
| `npm run dev:web` | Runs only the Booth Web App dev server. |
| `npm run build` | Builds shared contracts, server, and web app. |
| `npm run build:demo` | Builds the static headless demo (shared contracts + web app, relative paths). |
| `npm start` | Runs the built Booth Server. |
| `npm run test` | Runs server and web test suites. |
| `npm run typecheck` | Typechecks shared contracts, server, and web app. |
| `npm run presubmit` | Runs the Google Style check for changes over 100 lines (working tree against `HEAD`; `--base <git-ref>` for CI). |
| `npm run assets` | Regenerates placeholder assets via `scripts/generate-assets.py`. |

## Headless demo

The bundled example Event lives in `apps/web/src/lib/api/demo.ts` with assets in `apps/web/public/demo/`. It is selected at runtime by `?demo=event` / `?headless=1` or at build time by `--mode demo`:

```bash
npm run build:demo
npm run preview -w apps/web
```

The build sets a relative base path so it works from the GitHub Pages project subpath. `.github/workflows/demo-pages.yml` deploys `apps/web/dist` to <https://cas153.github.io/photobooth/> when the repository's Pages source is set to **GitHub Actions**. The demo disables server-backed storage, email, Immich, event links/QR, and admin writes; use a Booth Server for those.

## Verification gates

Run all three before closing a change that touches the app or contracts:

```bash
npm run typecheck
npm run test
npm run build
```

If you change `packages/shared` contracts, build that package first so workspace declarations are fresh:

```bash
npm run build -w packages/shared
npm run typecheck
npm run test
npm run build
```

For changes over 100 changed lines (added + removed), also run the Google Style presubmit check:

```bash
npm run presubmit
```

It compares the working tree to `HEAD` by default and accepts `--base <git-ref>` for CI. The milestone commit helper and `.github/workflows/presubmit.yml` run it automatically.

## Project layout

| Path | What it is |
|---|---|
| `apps/web` | Booth Web App (React + Vite + Konva). |
| `apps/web/public/demo` | Bundled Party theme (Backdrops, frames, Photo templates) and Party sticker pack for the headless demo. |
| `apps/server` | Booth Server (Fastify API, storage, email, Immich, admin). |
| `packages/shared` | Shared contract types — the single writer of contract shapes. |
| `backgrounds/` | Legacy flat Backdrop images (used only when no Theme packs are present). |
| `stickers/` | Independent sticker packs, one folder per pack id. |
| `themes/` | Theme packs: `backdrops/`, `frames/`, and Photo template JSON in `photo-templates/`. |
| `data/` | Runtime state (gitignored). |
| `docs/` | Architecture, modules, glossary, deployment, cameras, security, wishlist, development. |
| `scripts/` | Build/commit helper scripts. |
| `BUG_QUEUE.md` | Request queue for project work. |

## Contracts rule

`packages/shared` is the single writer of contract shapes. Apps send change requests rather than editing contract types locally. When a contract changes, update the shared package, rebuild it, and update the docs that describe it.

## Documentation maintenance

Documentation must stay in sync with the code that ships with it:

- When you add, remove, or rename a module, or change an exported interface, API route, config shape, or storage path, update [`modules.md`](modules.md) and [`glossary.md`](glossary.md).
- When guest or host behavior changes, update [`README.md`](../README.md) and [`requirements.md`](../requirements.md).
- When deployment or env variables change, update [`deployment.md`](deployment.md).
- When security posture changes, update [`security.md`](security.md).

The goal is to prevent messy interfaces and code smells: the module lists are the map of the boundaries.

## Request queue and milestones

Large feature changes are recorded in [`BUG_QUEUE.md`](../BUG_QUEUE.md) with sequential `BUG-nnn` ids for context and referenced in the git commit message. Discussions about the codebase are answered directly and are not logged; small fixes and chores are committed without an entry. If the user asks not to use the queue, commit without an entry. Keep completed entries as an audit trail; do not delete them.

When an entry is done:

1. Run the verification gates above.
2. Update the queue entry with resolution and actual verification results.
3. Commit the milestone with the helper:

```bash
node scripts/commit-milestone.mjs BUG-<nnn> "<message>"
```

The helper verifies the entry is `done`, stages the working tree, and includes the BUG id in the commit message. Push when the remote is live.

## Browser testing

For UI/admin changes, test the built app in a real browser against a scratch Booth Server. Use the demo camera (`?demo=1`) when no camera is available. For the headless demo, test the static build (`npm run build:demo && npm run preview -w apps/web`) or run only the web dev server with `npm run dev:web` and `?demo=event`; it tries the real camera first and falls back to the synthetic demo camera. Clean up any scratch data directory and server process afterward.

## Theme and Photo template schema

See [`theme-packs.md`](theme-packs.md) for the Theme pack and Photo template schema, including the slot/frame coordinates artists and image-generation tools need.
