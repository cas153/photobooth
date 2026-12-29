import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Atomic JSON write: temp file + rename, so a crash never leaves half a file.
 * Shared by every JSON-backed store (config, photos index, email queue, state).
 */
export function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  renameSync(tmp, file);
}

/**
 * Read and parse a JSON file, returning `fallback` when the file is missing or
 * corrupt. `onError` lets callers log a module-specific message.
 */
export function readJsonFile<T>(file: string, fallback: T, onError?: (err: unknown) => void): T {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch (err) {
    onError?.(err);
    return fallback;
  }
}
