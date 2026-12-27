import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvFile, projectRoot } from '../src/load-env.js';

describe('loadEnvFile', () => {
  const tmpDirs: string[] = [];
  const cleanVars = ['ENV_FILE', 'PB_TEST_LOADED', 'PB_TEST_PRECEDENCE'];

  afterEach(() => {
    for (const d of tmpDirs) rmSync(d, { recursive: true, force: true });
    tmpDirs.length = 0;
    for (const v of cleanVars) delete process.env[v];
  });

  it('projectRoot() resolves to the workspace root (package.json with workspaces)', () => {
    const pkg = JSON.parse(readFileSync(join(projectRoot(), 'package.json'), 'utf8')) as {
      workspaces?: unknown;
    };
    expect(Array.isArray(pkg.workspaces)).toBe(true);
  });

  it('loads values from $ENV_FILE', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pb-env-'));
    tmpDirs.push(dir);
    const file = join(dir, 'custom.env');
    writeFileSync(file, 'PB_TEST_LOADED=yes\n');
    process.env.ENV_FILE = file;
    expect(loadEnvFile()).toBe(file);
    expect(process.env.PB_TEST_LOADED).toBe('yes');
  });

  it('does not override variables already set in the environment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pb-env-'));
    tmpDirs.push(dir);
    const file = join(dir, 'custom.env');
    writeFileSync(file, 'PB_TEST_PRECEDENCE=from_file\n');
    process.env.ENV_FILE = file;
    process.env.PB_TEST_PRECEDENCE = 'from_shell';
    loadEnvFile();
    expect(process.env.PB_TEST_PRECEDENCE).toBe('from_shell');
  });

  it('is a no-op when $ENV_FILE does not exist', () => {
    process.env.ENV_FILE = join(tmpdir(), 'definitely-missing-photobooth.env');
    expect(loadEnvFile()).toBeNull();
  });
});