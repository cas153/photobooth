# Agent Instructions — Photobooth

## Async request queue (project rule)

- **All human agent requests for this project are enqueued asynchronously** in
  `BUG_QUEUE.md` instead of being acted on immediately. Record the request first.
- Each request gets the next sequential `BUG-<nnn>` id and a status of
  `queued`, plus: priority, reported date, request text, repro/context, and
  acceptance criteria.
- **In the agent loop**, read `BUG_QUEUE.md` and pick up `queued` items in
  priority order **when context budget allows**. Move the item to
  `in_progress`, implement the fix, verify it, then move it to `done` with
  resolution + verification notes.
- **Pause for human input on critical ambiguities** or conflicts with the
  written requirement before implementing. Record the clarified acceptance
  criteria in the queue entry.
- Keep completed entries in the file as an audit trail — do not delete them.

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
