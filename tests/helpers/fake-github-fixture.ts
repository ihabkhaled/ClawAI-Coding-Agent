import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env, execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

import { startFakeGithubServer } from './fake-github-server';
import { runGit } from './worktree-repository';

import type { CommandResult } from '../../src/core/command-spec';
import type { GhRunner } from '../../src/sdk/pr-tool.types';
import type { FakeGithubMode, FakeGithubState } from './fake-github-server';

export type FixtureRun = (
  executable: string,
  args: readonly string[],
  cwd: string,
  signal?: AbortSignal,
) => Promise<CommandResult>;

export interface FakeGithubFixture {
  readonly url: string;
  readonly state: FakeGithubState;
  setMode(mode: FakeGithubMode, slowMs?: number): void;
  /** Same shape as `runPullRequestCommand`: `gh` is the fake, `git` is real. */
  readonly run: FixtureRun;
  dispose(): Promise<void>;
}

export interface FakeGithubOptions {
  readonly timeoutMs?: number;
  readonly outputLimitBytes?: number;
}

const FAKE_GH = fileURLToPath(new URL('./fake-gh.mjs', import.meta.url));
const KEPT = [
  'PATH',
  'Path',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
];

function cleanEnvironment(extra: Record<string, string>): Record<string, string> {
  const kept = Object.entries(env).filter(
    (entry): entry is [string, string] => KEPT.includes(entry[0]) && entry[1] !== undefined,
  );
  return { ...Object.fromEntries(kept), ...extra };
}

function execute(
  command: string,
  args: readonly string[],
  cwd: string,
  environment: Record<string, string>,
  options: Required<FakeGithubOptions>,
  signal: AbortSignal | undefined,
): Promise<CommandResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, [...args], { cwd, env: environment, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let cancelled = false;
    let forced = false;
    const stop = (): void => {
      forced = true;
      child.kill();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, options.timeoutMs);
    const onAbort = (): void => {
      cancelled = true;
      stop();
    };
    if (signal?.aborted === true) onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const take = (current: string, chunk: Buffer): string => {
      if (current.length + chunk.length > options.outputLimitBytes) {
        truncated = true;
        return current;
      }
      return current + chunk.toString('utf8');
    };
    child.stdout.on('data', (chunk: Buffer) => (stdout = take(stdout, chunk)));
    child.stderr.on('data', (chunk: Buffer) => (stderr = take(stderr, chunk)));
    child.on('close', (code, killedBy) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({
        executablePath: command,
        executableHash: '',
        stdout,
        stderr,
        exitCode: code,
        signal: killedBy,
        startedAt: new Date(started).toISOString(),
        durationMs: Date.now() - started,
        timedOut,
        cancelled,
        truncated,
        forciblyTerminated: forced,
      });
    });
    child.on('error', (error) => {
      stderr += error.message;
    });
  });
}

/** The fake GitHub server and a `run` that sends every `gh` call to it. */
export async function startFakeGithub(options: FakeGithubOptions = {}): Promise<FakeGithubFixture> {
  const server = await startFakeGithubServer();
  const limits = {
    timeoutMs: options.timeoutMs ?? 20_000,
    outputLimitBytes: options.outputLimitBytes ?? 4_194_304,
  };
  const ghEnvironment = cleanEnvironment({
    FAKE_GH_API: server.url,
    FAKE_GH_REPO: `${server.state.owner}/${server.state.repo}`,
  });
  const run: FixtureRun = (executable, args, cwd, signal) =>
    executable === 'gh'
      ? execute(execPath, [FAKE_GH, ...args], cwd, ghEnvironment, limits, signal)
      : execute(executable, args, cwd, cleanEnvironment({}), limits, signal);
  return {
    url: server.url,
    state: server.state,
    setMode: server.setMode,
    run,
    dispose: server.dispose,
  };
}

/** The `gh` runner the pull request tools take, built on the fixture. */
export function ghRunnerFor(fixture: Pick<FakeGithubFixture, 'run'>): GhRunner {
  return async (args, cwd, signal) => {
    const result = await fixture.run('gh', args, cwd, signal);
    return {
      exitCode: result.exitCode ?? 1,
      stdout: result.stdout,
      stderr: result.stderr,
      timedOut: result.timedOut,
      aborted: result.cancelled,
    };
  };
}

export interface RemoteRepository {
  readonly base: string;
  /** The working clone, on `main`. */
  readonly work: string;
  /** The bare repository standing in for `origin`. */
  readonly origin: string;
  branch(name: string): Promise<void>;
  commitFile(file: string, text: string): Promise<void>;
  /** Two branches change the same line, then `git merge` stops with real conflict markers in `conflict.txt`. */
  makeConflict(): Promise<{ readonly file: string }>;
  dispose(): Promise<void>;
}

/** A bare origin and a clone on `main` with three commits, in a real temp folder. No network. */
export async function gitRepositoryWithRemote(): Promise<RemoteRepository> {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), 'clawai-fake-gh-')));
  const origin = path.join(base, 'origin.git');
  const work = path.join(base, 'work');
  await mkdir(origin);
  await mkdir(work);
  await runGit(origin, ['init', '--bare', '--initial-branch=main']);
  await runGit(work, ['init', '--initial-branch=main']);
  for (const [key, value] of [
    ['user.email', 'clawai-test@example.invalid'],
    ['user.name', 'ClawAI Test'],
    ['core.autocrlf', 'false'],
  ] as const) {
    await runGit(work, ['config', key, value]);
  }
  await runGit(work, ['remote', 'add', 'origin', origin]);
  const commitFile = async (file: string, text: string): Promise<void> => {
    await mkdir(path.dirname(path.join(work, file)), { recursive: true });
    await writeFile(path.join(work, file), text);
    await runGit(work, ['add', '--', file]);
    await runGit(work, ['commit', '-m', `change ${file}`]);
  };
  await commitFile('README.md', 'first\n');
  await commitFile('src/code.ts', 'one\ntwo\nthree\n');
  await commitFile('conflict.txt', 'alpha\nshared\nomega\n');
  await runGit(work, ['push', '-u', 'origin', 'main']);
  return {
    base,
    work,
    origin,
    branch: async (name) => {
      await runGit(work, ['checkout', '-b', name]);
    },
    commitFile,
    makeConflict: async () => {
      await runGit(work, ['checkout', '-b', 'left', 'main']);
      await commitFile('conflict.txt', 'alpha\nleft side\nomega\n');
      await runGit(work, ['checkout', '-b', 'right', 'main']);
      await commitFile('conflict.txt', 'alpha\nright side\nomega\n');
      await runGit(work, ['checkout', 'left']);
      // The merge is meant to stop: exit 1 with the markers written to the file.
      await runGit(work, ['merge', 'right']).catch(() => '');
      return { file: 'conflict.txt' };
    },
    dispose: () => rm(base, { force: true, recursive: true, maxRetries: 3 }),
  };
}
