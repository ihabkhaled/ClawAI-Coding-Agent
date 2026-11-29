import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { copyCommittableFiles } from '../../scripts/security-check-lib.mjs';

let root = '';
let destination = '';

const write = (name: string, text: string): void => {
  mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  writeFileSync(path.join(root, name), text);
};
const git = (...args: string[]): void => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
};

describe('what the local secret scan reads', () => {
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'claw-scan-source-'));
    destination = mkdtempSync(path.join(tmpdir(), 'claw-scan-copy-'));
    git('init', '--quiet');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(destination, { recursive: true, force: true });
  });

  it('reads tracked and new files, and leaves ignored downloads out', () => {
    write('.gitignore', 'downloads/\n');
    write('src/tracked.ts', 'tracked');
    git('add', '.gitignore', 'src/tracked.ts');
    write('src/nested/new file.ts', 'new');
    write('downloads/editor.js', 'ignored');

    const copied = copyCommittableFiles(root, destination);

    expect(copied).toBe(3);
    expect(readFileSync(path.join(destination, 'src/tracked.ts'), 'utf8')).toBe('tracked');
    expect(readFileSync(path.join(destination, 'src/nested/new file.ts'), 'utf8')).toBe('new');
    expect(existsSync(path.join(destination, 'downloads'))).toBe(false);
  });

  it('reads a tracked file even when an ignore rule also matches it', () => {
    write('.gitignore', 'builds/\n');
    write('builds/forced.json', 'committed');
    git('add', '-f', 'builds/forced.json');

    copyCommittableFiles(root, destination);

    expect(existsSync(path.join(destination, 'builds/forced.json'))).toBe(true);
  });

  it('skips a tracked file that was deleted', () => {
    write('gone.ts', 'x');
    git('add', 'gone.ts');
    rmSync(path.join(root, 'gone.ts'));

    expect(copyCommittableFiles(root, destination)).toBe(0);
  });

  it('fails loudly outside a git repository, so nothing is reported as scanned', () => {
    rmSync(path.join(root, '.git'), { recursive: true, force: true });

    expect(() => copyCommittableFiles(root, destination)).toThrow(/git ls-files/u);
  });
});
