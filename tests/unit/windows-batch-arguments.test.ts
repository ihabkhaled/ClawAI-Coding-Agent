import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { spawnFromPath } from '../../src/infrastructure/spawn-from-path';

/**
 * A Windows batch file that forwards `%*` makes `cmd.exe` read its arguments a
 * second time, so an argument has to arrive as the text that was approved and
 * never as a command (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh,
 * GHSA-w3gc-668g-rf8f in cross-spawn up to 7.0.6). The batch file here only
 * prints what it was given, and the "injected" command only writes a marker file.
 */
describe.skipIf(process.platform !== 'win32')('arguments handed to a batch file', () => {
  let folder = '';
  let script = '';

  beforeAll(() => {
    // A space in the folder, as in `C:\Program Files\nodejs\npm.cmd`.
    folder = mkdtempSync(path.join(tmpdir(), 'claw batch args '));
    script = path.join(folder, 'forward.cmd');
    writeFileSync(
      path.join(folder, 'print.js'),
      'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n',
    );
    writeFileSync(script, `@echo off\r\n"${process.execPath}" "%~dp0print.js" %*\r\n`);
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const received = (args: readonly string[]): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const child = spawnFromPath(script, args, { cwd: folder, windowsHide: true });
      let text = '';
      child.stdout?.on('data', (chunk: Buffer) => (text += chunk.toString()));
      child.on('error', reject);
      child.on('close', () => {
        try {
          resolve(JSON.parse(text));
        } catch {
          resolve(text);
        }
      });
    });

  it('arrive as written when nothing in them is special', async () => {
    expect(await received(['--check', 'two words'])).toEqual(['--check', 'two words']);
  }, 60_000);

  it('never run as a command after a quote', async () => {
    const args = ['" & echo ran> injected.txt & "'];

    expect(await received(args)).toEqual(args);
    expect(existsSync(path.join(folder, 'injected.txt'))).toBe(false);
  }, 60_000);

  it('keep their backslashes and never split or swallow the next one', async () => {
    for (const args of [
      ['x\\\\" --evil'],
      ['C:\\some\\dir\\\\', '--check'],
      ['ends with one\\', '--check'],
    ]) {
      expect(await received(args), JSON.stringify(args)).toEqual(args);
    }
  }, 60_000);

  it('are refused with a line break, which cmd.exe cannot carry', async () => {
    await expect(received(['one\r\necho ran> broken.txt'])).rejects.toThrow(TypeError);
    expect(existsSync(path.join(folder, 'broken.txt'))).toBe(false);
  }, 60_000);
});
