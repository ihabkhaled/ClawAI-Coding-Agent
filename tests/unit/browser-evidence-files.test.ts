import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BrowserEvidenceFiles } from '../../src/infrastructure/browser-evidence-files';

describe('BrowserEvidenceFiles', () => {
  let base = '';
  let files: BrowserEvidenceFiles;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'claw-evidence-'));
    files = new BrowserEvidenceFiles(join(base, 'root'));
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('writes, reads, lists and removes below its root', async () => {
    await files.writeFile('report-1/report.json', '{}');

    expect(await files.readFile('report-1/report.json', 10)).toEqual(Buffer.from('{}'));
    expect(await files.listDirectories('')).toEqual(['report-1']);
    expect(await files.directoryModifiedAt('report-1')).toBeGreaterThan(0);

    await files.removeDirectory('report-1');
    expect(await files.listDirectories('')).toEqual([]);
  });

  it('answers empty when there is no browser folder, file or room', async () => {
    expect(await files.listDirectories('')).toEqual([]);
    expect(await files.readFile('report-1/report.json', 10)).toBeUndefined();
    expect(await files.directoryModifiedAt('report-1')).toBeUndefined();
    await files.writeFile('report-1/report.json', 'longer than four');
    expect(await files.readFile('report-1/report.json', 4)).toBeUndefined();
  });

  it('refuses a path that leaves the root, and never removes the root itself', async () => {
    await files.writeFile('report-1/report.json', '{}');

    await expect(files.writeFile('../outside.txt', 'x')).rejects.toThrow('left its folder');
    await expect(files.readFile('report-1/../../outside.txt', 10)).rejects.toThrow(
      'left its folder',
    );
    await expect(files.removeDirectory('..')).rejects.toThrow('left its folder');
    await expect(files.removeDirectory('')).rejects.toThrow('left its folder');
    expect((await stat(join(base, 'root'))).isDirectory()).toBe(true);
  });
});
