import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refusals = vi.hoisted(() => ({ remaining: 0 }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    rename: async (from: string, to: string): Promise<void> => {
      if (refusals.remaining > 0) {
        refusals.remaining -= 1;
        throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
      }
      await real.rename(from, to);
    },
  };
});

import { RENAME_MAX_ATTEMPTS } from '../../src/core/cross-window-mailbox.constants';
import { replaceFileAtomically } from '../../src/infrastructure/atomic-file';

import type * as FsPromises from 'node:fs/promises';

describe('replaceFileAtomically', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'claw-atomic-'));
    refusals.remaining = 0;
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('writes the whole file and leaves no temporary file', async () => {
    await replaceFileAtomically(join(dir, 'a.tmp'), join(dir, 'a.json'), '{"a":1}');
    expect(await readFile(join(dir, 'a.json'), 'utf8')).toBe('{"a":1}');
    expect(await readdir(dir)).toEqual(['a.json']);
  });

  it('replaces an existing file whole', async () => {
    await writeFile(join(dir, 'a.json'), 'old and much longer than the new text');
    await replaceFileAtomically(join(dir, 'a.tmp'), join(dir, 'a.json'), 'new');
    expect(await readFile(join(dir, 'a.json'), 'utf8')).toBe('new');
  });

  it('tries the rename again when Windows says the target is busy', async () => {
    refusals.remaining = RENAME_MAX_ATTEMPTS - 1;
    await replaceFileAtomically(join(dir, 'a.tmp'), join(dir, 'a.json'), 'kept');
    expect(refusals.remaining).toBe(0);
    expect(await readFile(join(dir, 'a.json'), 'utf8')).toBe('kept');
  });

  it('gives up after a bounded number of tries, removes its temporary file and throws', async () => {
    refusals.remaining = RENAME_MAX_ATTEMPTS + 5;
    await expect(
      replaceFileAtomically(join(dir, 'a.tmp'), join(dir, 'a.json'), 'lost'),
    ).rejects.toThrow(/EBUSY/u);
    expect(refusals.remaining).toBe(5);
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses a temporary name that already exists', async () => {
    await mkdir(join(dir, 'a.tmp'));
    await expect(
      replaceFileAtomically(join(dir, 'a.tmp'), join(dir, 'a.json'), 'x'),
    ).rejects.toThrow();
  });
});
