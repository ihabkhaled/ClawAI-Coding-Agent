import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  MAX_FOLLOWED_FILE_BYTES,
  mayFollowFile,
} from '../../src/infrastructure/followed-file-guard';

describe('mayFollowFile', () => {
  let base = '';
  let folder = '';

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'claw-follow-'));
    folder = path.join(base, 'project');
    await mkdir(folder);
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  async function file(name: string, content: string | Uint8Array): Promise<string> {
    const target = path.join(folder, name);
    await writeFile(target, content);
    return target;
  }

  it('allows an ordinary text file', async () => {
    expect(await mayFollowFile(folder, await file('a.ts', 'const a = 1;'))).toBe(true);
  });

  it('refuses binary, very large, notebook, missing and folder targets', async () => {
    const large = 'a'.repeat(MAX_FOLLOWED_FILE_BYTES + 1);

    expect(await mayFollowFile(folder, await file('a.bin', Uint8Array.of(65, 0, 66)))).toBe(false);
    expect(await mayFollowFile(folder, await file('big.txt', large))).toBe(false);
    expect(await mayFollowFile(folder, await file('a.ipynb', '{}'))).toBe(false);
    expect(await mayFollowFile(folder, path.join(folder, 'missing.ts'))).toBe(false);
    expect(await mayFollowFile(folder, folder)).toBe(false);
  });

  it('refuses a file outside the folder', async () => {
    const outside = path.join(base, 'outside.ts');
    await writeFile(outside, 'x');

    expect(await mayFollowFile(folder, outside)).toBe(false);
  });

  it('refuses a linked folder that leads outside', async () => {
    const outside = path.join(base, 'elsewhere');
    await mkdir(outside);
    await writeFile(path.join(outside, 'a.ts'), 'x');
    // A junction needs no special right on Windows; other systems ignore the type.
    await symlink(outside, path.join(folder, 'linked'), 'junction');

    expect(await mayFollowFile(folder, path.join(folder, 'linked', 'a.ts'))).toBe(false);
  });
});
