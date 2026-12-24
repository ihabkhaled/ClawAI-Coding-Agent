import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import {
  HOST_TEST_DOCKERFILE,
  HOST_TEST_IMAGE,
  HOST_TEST_SCRIPT,
  hostTestRunArgs,
  parseUntrackedList,
  sendArchives,
} from '../../scripts/host-tests-container-lib.mjs';
import { launchArguments } from '../vscode-e2e/vscode-harness.constants';

describe('editor lane in a container', () => {
  it('runs the editor on a virtual display, never on the desktop', () => {
    expect(HOST_TEST_SCRIPT).toContain('xvfb-run -a npm run test:host');
  });

  it('builds on a pinned base and adds the trash tool the editor calls', () => {
    expect(HOST_TEST_DOCKERFILE).toMatch(
      /^FROM mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble\n/u,
    );
    expect(HOST_TEST_DOCKERFILE).toContain('libglib2.0-bin');
  });

  it('runs as an unprivileged user in the pinned image', () => {
    const args = hostTestRunArgs();
    expect(args).toContain(HOST_TEST_IMAGE);
    expect(args).toContain('--init');
    expect(args[args.indexOf('--user') + 1]).toBe('pwuser');
    expect(args).not.toContain('--privileged');
    expect(args).not.toContain('-v');
  });

  it('drops the editor sandbox only inside the container', () => {
    expect(launchArguments({})).not.toContain('--no-sandbox');
    expect(launchArguments({ CLAW_EDITOR_NO_SANDBOX: 'true' })).not.toContain('--no-sandbox');
    expect(launchArguments({ CLAW_EDITOR_NO_SANDBOX: '1' })).toContain('--no-sandbox');
    expect(launchArguments({ CLAW_EDITOR_NO_SANDBOX: '1' })).toContain('--password-store=basic');
    expect(launchArguments({})).not.toContain('--password-store=basic');
    const args = hostTestRunArgs();
    expect(args[args.indexOf('CLAW_EDITOR_NO_SANDBOX=1') - 1]).toBe('-e');
  });

  it('answers the editor starter before it can ask a question', () => {
    // Docker on Windows runs a WSL kernel, and the editor's Linux starter then waits for y/N.
    const args = hostTestRunArgs();
    expect(args[args.indexOf('DONT_PROMPT_WSL_INSTALL=1') - 1]).toBe('-e');
  });

  it('can run the click-through lane, also on a virtual display', () => {
    expect(hostTestRunArgs('', 'vscode').at(-1)).toContain('xvfb-run -a npm run test:vscode');
    expect(hostTestRunArgs('').at(-1)).toBe(HOST_TEST_SCRIPT);
  });

  it.each(['', 'live', 'test:host && curl evil', '__proto__', 'toString'])(
    'refuses the lane %j',
    (lane) => {
      expect(() => hostTestRunArgs('', lane)).toThrow(/lane is/u);
    },
  );

  it('passes the requested editor version through', () => {
    expect(hostTestRunArgs('1.106.0')).toContain('CLAW_TEST_VSCODE_VERSION=1.106.0');
    expect(hostTestRunArgs('')).toContain('CLAW_TEST_VSCODE_VERSION=');
  });

  it.each(['stable', '1.106', '1.106.0; rm -rf /', '$(id)'])('refuses the version %s', (value) => {
    expect(() => hostTestRunArgs(value)).toThrow(/must look like/u);
  });

  it('adds no name unless one is asked for', () => {
    expect(hostTestRunArgs('', 'host')).not.toContain('--name');
    expect(hostTestRunArgs('', 'host', '')).not.toContain('--name');
  });

  it('names the container right after --rm', () => {
    const args = hostTestRunArgs('', 'vscode', 'claw-t15');
    expect(args.slice(0, 4)).toEqual(['run', '--rm', '--name', 'claw-t15']);
  });

  it.each(['has space', '-leading', 'a'.repeat(64), 'x;rm -rf', '$(id)', '.dot', 'a/b'])(
    'refuses the container name %j',
    (name) => {
      expect(() => hostTestRunArgs('', 'host', name)).toThrow(/CLAW_CONTAINER_NAME must/u);
    },
  );

  it('accepts a 63 character name', () => {
    expect(hostTestRunArgs('', 'host', 'a'.repeat(63))).toContain('a'.repeat(63));
  });

  it('extracts with -i so the archive after the zero blocks is read too', () => {
    expect(HOST_TEST_SCRIPT).toContain('tar -x -i -C /tmp/w');
  });

  it('reads the NUL separated list of untracked files', () => {
    expect(parseUntrackedList('a.ts\0b/c.ts\0')).toEqual(['a.ts', 'b/c.ts']);
    expect(parseUntrackedList('a.ts\0b.ts')).toEqual(['a.ts', 'b.ts']);
    expect(parseUntrackedList('')).toEqual([]);
    expect(parseUntrackedList('\0')).toEqual([]);
    expect(parseUntrackedList('my file.ts\0')).toEqual(['my file.ts']);
  });

  it('delivers both archives to one extracting tar, the untracked file last', async () => {
    const source = mkdtempSync(path.join(tmpdir(), 'claw-archive-src-'));
    const target = mkdtempSync(path.join(tmpdir(), 'claw-archive-dst-'));
    try {
      writeFileSync(path.join(source, 'tracked.txt'), 'one');
      writeFileSync(path.join(source, 'untracked.txt'), 'two');
      const make = (file: string): Buffer =>
        spawnSync('tar', ['-cf', '-', '-C', source, file], { maxBuffer: 1 << 24 }).stdout;
      const extractor = spawn('tar', ['-x', '-i', '-C', target], {
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      const done = new Promise<void>((resolve) =>
        extractor.on('close', () => {
          resolve();
        }),
      );
      sendArchives(Readable.from([make('tracked.txt')]), make('untracked.txt'), extractor.stdin);
      await done;
      expect(readFileSync(path.join(target, 'tracked.txt'), 'utf8')).toBe('one');
      expect(readFileSync(path.join(target, 'untracked.txt'), 'utf8')).toBe('two');
    } finally {
      rmSync(source, { force: true, recursive: true });
      rmSync(target, { force: true, recursive: true });
    }
  });

  it('runs only the named spec files, and refuses a path with a shell character', () => {
    const script = hostTestRunArgs(undefined, 'vscode', '', ['tests/vscode-e2e/a.e2e.ts']).at(-1);
    expect(script).toContain('npm run test:vscode -- tests/vscode-e2e/a.e2e.ts');
    expect(() => hostTestRunArgs(undefined, 'vscode', '', ['a; rm -rf /'])).toThrow(/letters/u);
  });

  it('repeats the named specs in one container, and refuses a count that is not 1 to 20', () => {
    const script = hostTestRunArgs(undefined, 'vscode', '', ['tests/vscode-e2e/a.e2e.ts'], 5).at(
      -1,
    );
    expect(script).toContain('npm run test:vscode -- tests/vscode-e2e/a.e2e.ts --repeat-each=5');
    expect(hostTestRunArgs(undefined, 'vscode', '', [], 1).at(-1)).not.toContain('repeat-each');
    for (const bad of [0, 21, 1.5, 'x; ls']) {
      expect(() => hostTestRunArgs(undefined, 'vscode', '', [], bad)).toThrow(/CLAW_LANE_REPEAT/u);
    }
  });
});
