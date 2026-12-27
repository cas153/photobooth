import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `.env` support without a dependency, using Node's built-in
 * `process.loadEnvFile` (Node ≥ 20.12). Two rules keep it predictable:
 *
 *  1. Variables already present in the environment (shell export, Docker
 *     `environment:`) always win — loadEnvFile never overrides them, so
 *     `.env` only fills gaps.
 *  2. The file is located relative to THIS module, not `process.cwd()`
 *     (which differs between `npm start`, workspace dev scripts, and
 *     Docker): we walk up to the npm-workspace root and use its `.env`.
 */

const moduleDir = dirname(fileURLToPath(import.meta.url));

function isWorkspaceRoot(dir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as {
      workspaces?: unknown;
    };
    return Array.isArray(pkg.workspaces);
  } catch {
    return false;
  }
}

let cachedRoot: string | null = null;

/** The npm-workspace root (the dir whose package.json declares "workspaces"). */
export function projectRoot(): string {
  if (cachedRoot) return cachedRoot;
  let dir = resolve(moduleDir);
  for (;;) {
    if (isWorkspaceRoot(dir)) {
      cachedRoot = dir;
      return dir;
    }
    const parent = resolve(dir, '..');
    if (parent === dir) break; // filesystem root reached
    dir = parent;
  }
  cachedRoot = moduleDir;
  return moduleDir;
}

/**
 * Load `.env` (or `$ENV_FILE` when set) into `process.env`.
 * A missing file is a no-op, not an error.
 * @returns the path that was loaded, or null when nothing was loaded.
 */
export function loadEnvFile(): string | null {
  const explicit = process.env.ENV_FILE?.trim();
  if (explicit) {
    if (!existsSync(explicit)) return null;
    process.loadEnvFile(explicit);
    return explicit;
  }
  const file = resolve(projectRoot(), '.env');
  if (!existsSync(file)) return null;
  process.loadEnvFile(file);
  return file;
}