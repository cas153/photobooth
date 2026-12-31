# Contributing

Thanks for helping with BoothStack. It is a beta, community-run project; small, focused changes are easiest to review.

## Before you start

- Read [`requirements.md`](requirements.md) for the current V1 scope and [`docs/wishlist.md`](docs/wishlist.md) for planned work.
- For larger changes, open an issue or discuss the approach first.
- Do not commit user data, photos, `.env` files, databases, or API keys. See [`docs/security.md`](docs/security.md).

## Development setup

```bash
npm install
npm run dev
```

See [`docs/development.md`](docs/development.md) for scripts, project layout, and browser testing.

## Verification gates

Run all three before opening a pull request or closing a change that touches the app or contracts:

```bash
npm run typecheck
npm run test
npm run build
```

If you change `packages/shared`, build that package first:

```bash
npm run build -w packages/shared
```

### Google Style presubmit

Any change over 100 changed lines (added + removed) must also pass the Google Style presubmit check:

```bash
npm run presubmit
```

The check compares the working tree to `HEAD` by default (including untracked files) and accepts `--base <git-ref>` for CI. It enforces Google TypeScript Style rules on changed TS/TSX lines; manually review the [Google Style Guide](https://google.github.io/styleguide/) and [TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) for rules the script does not cover. The milestone commit helper runs this check automatically, and `.github/workflows/presubmit.yml` runs it for pull requests.

## Contracts and interfaces

`packages/shared` is the single writer of contract shapes. Apps send change requests rather than editing contract types locally. If you change an exported interface, API route, config shape, or storage path, update the docs in the same change.

## Documentation maintenance

Keep the docs in sync with the code:

- Update [`docs/modules.md`](docs/modules.md) and [`docs/glossary.md`](docs/glossary.md) when modules or interfaces change.
- Update [`README.md`](README.md) and [`requirements.md`](requirements.md) when guest/host behavior changes.
- Update [`docs/deployment.md`](docs/deployment.md) and [`docs/security.md`](docs/security.md) when deployment or security posture changes.

The goal is to prevent messy interfaces and code smells: the module lists are the map of the boundaries.

## Pull request checklist

- [ ] The change is scoped to one problem.
- [ ] `npm run typecheck`, `npm run test`, and `npm run build` pass.
- [ ] If the change is over 100 changed lines, `npm run presubmit` passes and the Google Style Guide has been reviewed for rules the script does not cover.
- [ ] New behavior has tests where practical.
- [ ] No secrets, `.env` files, `data/` files, photos, or database files are included.
- [ ] Module/interface docs are updated if boundaries changed.
- [ ] README/requirements are updated if guest or host behavior changed.

## Request queue

Large feature changes are logged in [`BUG_QUEUE.md`](BUG_QUEUE.md) with sequential `BUG-nnn` ids for context, and the BUG id is referenced in the git commit message. Discussions about the codebase are answered directly and are not logged; small fixes and chores are committed without an entry. Completed entries stay in the file as an audit trail. When an entry is closed, run the verification gates and commit with:

```bash
node scripts/commit-milestone.mjs BUG-<nnn> "<message>"
```

## License

By contributing, you agree that your contributions are licensed under GPL-3.0-only. See [`LICENSE`](LICENSE).
