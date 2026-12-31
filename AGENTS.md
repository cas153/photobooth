# Agent Instructions — Photobooth

## Bug queue (project rule)

- **Discussions about the codebase do not use the queue.** Questions, explanations, reviews, and design conversations are answered directly — do not add a `BUG_QUEUE.md` entry for them.
- **Large feature changes are logged in `BUG_QUEUE.md` for context.** Record the entry before implementing: next sequential `BUG-<nnn>` id, status `queued`, priority, reported date, request text, repro/context, and acceptance criteria. Move it to `in_progress`, implement, verify, then move it to `done` with resolution + verification notes.
- **The queue entry is tied to the git commit message.** Reference the BUG id in the commit message for the change (use `node scripts/commit-milestone.mjs <BUG-ID> "<message>"` for a closed entry) so the queue entry and the commit carry the context together.
- **The user can opt out.** If the user asks not to use the queue for a change, implement and commit it without a `BUG_QUEUE.md` entry.
- Small, routine changes (typos, tiny fixes, chores) are committed directly and do not need a queue entry.
- **Pause for human input on critical ambiguities** or conflicts with the
  written requirement before implementing. Record the clarified acceptance
  criteria in the queue entry.
- Keep completed entries in the file as an audit trail — do not delete them.

## Google Style presubmit (project rule)

- Any change over 100 changed lines (added + removed) must pass the Google
  Style presubmit check: `npm run presubmit`.
- The check runs on changed TS/TSX lines and enforces the open Google
  TypeScript Style Guide; review the [Google Style Guide](https://google.github.io/styleguide/)
  and [TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)
  manually for rules the script does not cover.
- `scripts/commit-milestone.mjs` runs the presubmit check before committing,
  and `.github/workflows/presubmit.yml` runs it for pull requests.
- The threshold is measured from the working tree against `HEAD` locally and
  from the pull request base ref in CI.

## Milestone commits (project rule)

- **When a `BUG_QUEUE.md` entry is moved to `done`, commit the milestone
  immediately** using `node scripts/commit-milestone.mjs <BUG-ID> "<message>"`.
  The helper verifies the entry is `done`, stages the working tree, and commits
  with the BUG ID(s) in the message. Do not leave a closed issue uncommitted.
- Push to `origin` when the remote is live (check `git remote -v`). The commit
  must pass the verification gates below before it is created.

## Verification

- Run `npm run typecheck`, `npm run test`, and `npm run build` for changes that
  touch the app or contracts. Report actual results, not assumptions.
- Keep `packages/shared` as the single writer of contract shapes; apps send
  change requests rather than editing contract types locally.
