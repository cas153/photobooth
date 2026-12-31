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

Use `http://localhost:5173/?demo=1` for the synthetic demo camera (or `?demo=green` for a chroma-green test scene).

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
| `npm start` | Runs the built Booth Server. |
| `npm run test` | Runs server and web test suites. |
| `npm run typecheck` | Typechecks shared contracts, server, and web app. |
| `npm run assets` | Regenerates placeholder assets via `scripts/generate-assets.py`. |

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

## Project layout

| Path | What it is |
|---|---|
| `apps/web` | Booth Web App (React + Vite + Konva). |
| `apps/server` | Booth Server (Fastify API, storage, email, Immich, admin). |
| `packages/shared` | Shared contract types — the single writer of contract shapes. |
| `backgrounds/` | Backdrop images (legacy/flat fallback). |
| `stickers/` | Sticker packs (legacy/flat fallback). |
| `themes/` | Theme packs and Photo template JSON/assets (primary asset system). |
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

Project requests are recorded in [`BUG_QUEUE.md`](../BUG_QUEUE.md) with sequential `BUG-nnn` ids. Keep completed entries as an audit trail; do not delete them.

When an entry is done:

1. Run the verification gates above.
2. Update the queue entry with resolution and actual verification results.
3. Commit the milestone with the helper:

```bash
node scripts/commit-milestone.mjs BUG-<nnn> "<message>"
```

The helper verifies the entry is `done`, stages the working tree, and includes the BUG id in the commit message. Push when the remote is live.

## Browser testing

For UI/admin changes, test the built app in a real browser against a scratch Booth Server. Use the demo camera (`?demo=1`) when no camera is available, and clean up any scratch data directory and server process afterward.

## Theme and Photo template schema

See [`theme-packs.md`](theme-packs.md) for the Theme pack and Photo template schema, including the slot/frame coordinates artists and image-generation tools need.
