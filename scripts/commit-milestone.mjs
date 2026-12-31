#!/usr/bin/env node
// Commit the working tree for one or more closed bug-queue entries.
//
// Usage:
//   node scripts/commit-milestone.mjs <BUG-ID[,BUG-ID...]> "<commit message>"
//
// The helper verifies that every referenced BUG_QUEUE.md entry is marked
// `done`, runs the Google Style presubmit check for changes over 100 lines,
// stages all changes, and commits with the BUG ID(s) appended to the message.
// Run the verification gates (typecheck/test/build) before invoking this
// script.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [bugIdsArg, message] = process.argv.slice(2);

if (!bugIdsArg || !message) {
  console.error(
    'usage: node scripts/commit-milestone.mjs <BUG-ID[,BUG-ID...]> "<commit message>"',
  );
  process.exit(1);
}

const ids = bugIdsArg
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

if (ids.length === 0) {
  console.error('error: at least one BUG ID is required');
  process.exit(1);
}

const queuePath = new URL('../BUG_QUEUE.md', import.meta.url);
const queue = readFileSync(queuePath, 'utf8');

for (const id of ids) {
  const heading = new RegExp(`^### ${id} .*$`, 'm');
  const match = queue.match(heading);

  if (!match || match.index === undefined) {
    console.error(`error: ${id} not found in BUG_QUEUE.md`);
    process.exit(1);
  }

  const start = match.index;
  const next = queue.indexOf('\n### ', start + 1);
  const entry = queue.slice(start, next === -1 ? undefined : next);

  if (!/- \*\*Status:\*\* done/.test(entry)) {
    console.error(`error: ${id} is not marked done in BUG_QUEUE.md`);
    process.exit(1);
  }
}

try {
  execFileSync('node', ['scripts/presubmit-style.mjs'], { stdio: 'inherit' });
} catch {
  console.error('error: presubmit style check failed; fix violations before committing.');
  process.exit(1);
}

execFileSync('git', ['add', '-A'], { stdio: 'inherit' });
execFileSync(
  'git',
  ['commit', '-m', `${message} (${ids.join(', ')})`],
  { stdio: 'inherit' },
);
