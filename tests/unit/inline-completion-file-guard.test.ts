import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { mayCompleteFile } from '../../src/services/inline-completion-file-guard';

describe('mayCompleteFile', () => {
  let root = '';

  async function file(relative: string, text = 'let a = 1;'): Promise<string> {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text);
    return target;
  }

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'claw-inline-'));
    await mkdir(path.join(root, '.git'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('sends nothing from a file the user lists in .clawai/ignore or another agent ignore file', async () => {
    await file('.clawai/ignore', 'private/\n');
    await file('.cursorignore', 'cursor-only.ts\n');
    expect(await mayCompleteFile(root, await file('private/a.ts'), [])).toBe(false);
    expect(await mayCompleteFile(root, await file('cursor-only.ts'), [])).toBe(false);
    expect(await mayCompleteFile(root, await file('src/app.ts'), [])).toBe(true);
  });

  it('refuses everything when an ignore file cannot be used', async () => {
    await writeFile(path.join(root, '.aiexclude'), new Uint8Array([0x61, 0, 0x62]));
    expect(await mayCompleteFile(root, await file('src/app.ts'), [])).toBe(false);
  });

  it('allows an ordinary source file', async () => {
    expect(await mayCompleteFile(root, await file('src/app.ts'), ['**/dist/**'])).toBe(true);
  });

  it.each(['.env', '.env.local', 'config/credentials.json', '.ssh/config'])(
    'refuses the sensitive name %s',
    async (name) => {
      expect(await mayCompleteFile(root, await file(name), [])).toBe(false);
    },
  );

  it('refuses what the exclude setting names, and a pattern too long to check', async () => {
    const target = await file('private/app.ts');

    expect(await mayCompleteFile(root, target, ['private/**'])).toBe(false);
    expect(await mayCompleteFile(root, target, ['x'.repeat(201)])).toBe(false);
  });

  it('refuses a file, or a file in a folder, that git ignores', async () => {
    await file('.gitignore', '*.local.ts\ngenerated/\n');
    await file('src/.gitignore', 'draft.ts\n');

    expect(await mayCompleteFile(root, await file('a.local.ts'), [])).toBe(false);
    expect(await mayCompleteFile(root, await file('generated/deep/a.ts'), [])).toBe(false);
    expect(await mayCompleteFile(root, await file('src/draft.ts'), [])).toBe(false);
    expect(await mayCompleteFile(root, await file('src/kept.ts'), [])).toBe(true);
  });

  it('applies the repository rules when only a subfolder is open', async () => {
    await file('.gitignore', 'packages/app/notes.ts\n');
    const target = await file('packages/app/notes.ts');

    expect(await mayCompleteFile(path.join(root, 'packages', 'app'), target, [])).toBe(false);
  });

  it('refuses a file outside the folder and one that does not exist', async () => {
    const outside = await file('other/app.ts');

    expect(await mayCompleteFile(path.join(root, 'src'), outside, [])).toBe(false);
    expect(await mayCompleteFile(root, path.join(root, 'missing.ts'), [])).toBe(false);
  });

  it('refuses when a .gitignore cannot be read', async () => {
    const target = await file('src/app.ts');
    await mkdir(path.join(root, '.gitignore'));

    expect(await mayCompleteFile(root, target, [])).toBe(false);
  });

  // Creating a file link needs a privilege that Windows does not give by default.
  it.skipIf(process.platform === 'win32')('refuses a link to a key file', async () => {
    const link = path.join(root, 'notes.txt');
    await symlink(await file('.env'), link);

    expect(await mayCompleteFile(root, link, [])).toBe(false);
  });
});
