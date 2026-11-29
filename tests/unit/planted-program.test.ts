import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { executableCandidates } from '../../src/core/executable-candidates';
import { lockExecutableLookup } from '../../src/core/executable-lookup';
import { inheritedEnvironment } from '../../src/core/inherited-environment';
import { spawnFromPath, trustedExecutable } from '../../src/infrastructure/spawn-from-path';

/**
 * On Windows a program name with no folder is looked for in the working folder
 * first, so a repository that holds a `git.exe` or `npm.cmd` ran its own program
 * whenever the agent ran `git` or `npm` there. The planted programs here are
 * harmless: a copy of Node, and a script that writes one word.
 */
const root = fileURLToPath(new URL('../../', import.meta.url));
const VARIABLE = 'NoDefaultCurrentDirectoryInExePath';
const PLANTED = 'PLANTED-PROGRAM-RAN';

describe('looking up a program', () => {
  it('turns off the search of the working folder', () => {
    const environment: NodeJS.ProcessEnv = {};

    lockExecutableLookup(environment);

    expect(environment[VARIABLE]).toBe('1');
  });

  it('keeps it off for the programs the agent starts', () => {
    expect(inheritedEnvironment({ [VARIABLE]: '1', SECRET: 'no' })).toEqual({ [VARIABLE]: '1' });
  });

  it('never searches a PATH entry that depends on the working folder', () => {
    const candidates = executableCandidates('git', { PATH: '.;;tools;C:\\real\\bin' }, 'win32');

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => candidate.startsWith('C:\\real\\bin\\'))).toBe(true);
  });

  it('gives a child a PATH with absolute folders only, whoever set it', () => {
    // `.`, an empty entry (a trailing `:` is common) and `tools` all mean the project there.
    expect(inheritedEnvironment({ PATH: '.:/usr/bin::tools:/bin:' }, {}, 'linux')).toEqual({
      PATH: '/usr/bin:/bin',
    });
    expect(
      inheritedEnvironment({ Path: '.;"C:\\Program Files\\x";;tools;C:\\real' }, {}, 'win32'),
    ).toEqual({ Path: '"C:\\Program Files\\x";C:\\real' });
    expect(inheritedEnvironment({}, { PATH: './bin:/opt/bin' }, 'linux')).toEqual({
      PATH: '/opt/bin',
    });
  });

  it('is locked before anything else in every program the package ships', () => {
    for (const entry of ['src/extension.ts', 'src/headless/headless-main.ts', 'src/sdk/index.ts']) {
      // `export ... from` loads its module in source order too, so it counts.
      const first = /^(?:import|export)\b[^\n]*$/mu.exec(
        readFileSync(path.join(root, entry), 'utf8'),
      )?.[0];

      expect(first, entry).toMatch(/^import '[./]+(?:core\/)?executable-lookup-guard';$/u);
    }
  });

  it('starts programs by name only through the safe launcher', () => {
    const offenders = readdirSync(path.join(root, 'src'), { recursive: true, encoding: 'utf8' })
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => name.endsWith('.ts') && name !== 'infrastructure/spawn-from-path.ts')
      .filter((name) =>
        readFileSync(path.join(root, 'src', name), 'utf8').includes("from 'cross-spawn'"),
      );

    expect(offenders).toEqual([]);
  });
});

describe.skipIf(process.platform !== 'win32')('a program planted in the project folder', () => {
  let project = '';
  let before: string | undefined;

  const output = (name: string): string => {
    const run = spawnSync(name, ['--version'], {
      cwd: project,
      encoding: 'utf8',
      windowsHide: true,
    });
    return run.stdout.trim();
  };

  const collect = (
    name: string,
    args: readonly string[],
    environment: NodeJS.ProcessEnv = process.env,
  ): Promise<string> =>
    new Promise((resolve, reject) => {
      const child = spawnFromPath(name, args, {
        cwd: project,
        env: environment,
        windowsHide: true,
      });
      let text = '';
      child.stdout?.on('data', (chunk: Buffer) => (text += chunk.toString()));
      child.on('error', reject);
      child.on('close', () => {
        resolve(text.trim());
      });
    });

  beforeAll(() => {
    before = process.env[VARIABLE];
    project = mkdtempSync(path.join(tmpdir(), 'claw-planted-test-'));
    copyFileSync(process.execPath, path.join(project, 'git.exe'));
    writeFileSync(path.join(project, 'npm.cmd'), `@echo ${PLANTED}\r\n`);
    writeFileSync(path.join(project, 'claw-only-here.cmd'), `@echo ${PLANTED}\r\n`);
  });

  afterAll(() => {
    if (before === undefined) Reflect.deleteProperty(process.env, VARIABLE);
    else process.env[VARIABLE] = before;
    rmSync(project, { recursive: true, force: true });
  });

  it('would run without the lock, and does not with it', () => {
    Reflect.deleteProperty(process.env, VARIABLE);
    // Proof the planted file is a real threat in this process, so the next line means something.
    expect(output('git')).toBe(process.version);

    lockExecutableLookup();

    expect(output('git')).not.toBe(process.version);
  }, 60_000);

  it('is never what the safe launcher starts, even without the lock', async () => {
    Reflect.deleteProperty(process.env, VARIABLE);

    expect(await collect('npm', ['--version'])).toMatch(/^\d+\.\d+\.\d+/u);
    expect(await collect('git', ['--version'])).toMatch(/^git version/u);
  }, 60_000);

  it('is not what a real shim finds when it calls another program by name', async () => {
    const shims = mkdtempSync(path.join(tmpdir(), 'claw-planted-shim-'));
    // npm's own shims end the same way: `node "...\cli.js"`, with no folder.
    writeFileSync(path.join(shims, 'claw-shim.cmd'), '@echo off\r\nnode --version\r\n');
    writeFileSync(path.join(project, 'node.cmd'), `@echo ${PLANTED}\r\n`);
    const run = (environment: Record<string, string>): Promise<string> =>
      collect(path.join(shims, 'claw-shim.cmd'), [], environment);
    try {
      Reflect.deleteProperty(process.env, VARIABLE);
      // The control: without the variable in the child's environment the shim runs the planted one.
      expect(await run(inheritedEnvironment(process.env))).toBe(PLANTED);

      lockExecutableLookup();

      expect(await run(inheritedEnvironment(process.env))).toBe(process.version);
    } finally {
      rmSync(path.join(project, 'node.cmd'), { force: true });
      rmSync(shims, { recursive: true, force: true });
    }
  }, 60_000);

  it('is refused when it is the only program of that name', () => {
    expect(() => trustedExecutable('claw-only-here', project, process.env)).toThrow(
      /not found on PATH/u,
    );
  });

  it('still runs a path the caller spelled out', () => {
    expect(trustedExecutable('.\\npm.cmd', project, process.env)).toBe(
      path.join(project, 'npm.cmd'),
    );
  });
});
