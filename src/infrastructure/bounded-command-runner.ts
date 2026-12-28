import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { BoundedOutputBuffer } from '../core/bounded-output';
import { detectSandboxBlock } from '../core/command-sandbox-blocked';
import { commandSpecSchema, type CommandResult, type CommandSpec } from '../core/command-spec';
import { executableCandidates } from '../core/executable-candidates';
import { inheritedEnvironment } from '../core/inherited-environment';
import { INHERITED_ENVIRONMENT_KEYS } from '../core/inherited-environment.constants';
import { redactText } from '../core/redaction';

import { planCommandLaunch } from './command-launch-plan';
import { guardGitSpawn } from './git-program-baseline';
import { prepareGitSpawn, prepareHookedGitSpawn } from './hardened-git';
import { terminateProcess } from './process-terminator';
import { spawnFromPath } from './spawn-from-path';

import type { CommandSandboxReport } from '../core/command-sandbox.types';
import type { CommandExecutionResult } from '../services/agent-run-service.types';
import type { CommandLaunch, CommandSandboxBinding } from './command-launch-plan.types';
import type { ProcessTerminationHandle } from './process-terminator.types';
import type { ChildProcess, ChildProcessWithoutNullStreams } from 'node:child_process';

// cross-spawn's type declarations always return the general `ChildProcess`
// shape, unlike node:child_process's own overloads which narrow to
// `ChildProcessWithoutNullStreams` when `stdio` is omitted. We never pass a
// `stdio` option, so the streams are always piped at runtime; this asserts
// that instead of forcing it with `!`.
function assertPipedStdio(child: ChildProcess): asserts child is ChildProcessWithoutNullStreams {
  if (child.stdout === null || child.stderr === null || child.stdin === null) {
    throw new Error('Spawned process did not provide piped stdio.');
  }
}

export function runBoundedCommand(
  executable: string,
  arguments_: string[],
  cwd: string,
  signal: AbortSignal,
  input?: string,
): Promise<CommandExecutionResult> {
  const startedAt = Date.now();
  const outputLimit = 1024 * 1024;
  return new Promise((resolve, reject) => {
    const prepared = prepareGitSpawn(executable, arguments_, cwd, process.env);
    const child = spawnFromPath(executable, prepared.arguments, {
      cwd,
      env: prepared.environment,
      shell: false,
      windowsHide: true,
    });
    assertPipedStdio(child);
    if (input !== undefined) {
      // A command that exits without reading its input closes the pipe; that is not a failure.
      child.stdin.on('error', () => undefined);
      child.stdin.end(input);
    }
    // Same head-and-tail rule as the structured runner: a development command
    // that overruns is almost always one that failed, and the reason is at the
    // end. Decoding once at the end also stops a multi-byte character being
    // split across two chunk boundaries.
    const half = Math.max(1, Math.floor(outputLimit / 2));
    const buffers = {
      stdout: new BoundedOutputBuffer(outputLimit - half),
      stderr: new BoundedOutputBuffer(half),
    };
    child.stdout.on('data', (chunk: Buffer) => {
      buffers.stdout.append(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      buffers.stderr.append(chunk);
    });
    let termination: ProcessTerminationHandle | null = null;
    const terminate = (): void => {
      termination ??= terminateProcess(child);
    };
    const timeout = setTimeout(terminate, 5 * 60_000);
    const stopWaiting = (): void => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', aborted);
    };
    const cleanup = (): void => {
      stopWaiting();
      termination?.settle();
    };
    const aborted = (): void => {
      terminate();
      // Not `cleanup`: settling here would cancel the forced step that follows the polite one,
      // and a process that ignores the request would be left running. `close` settles it.
      stopWaiting();
      reject(new Error('ClawAI command execution was cancelled.'));
    };
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('close', (exitCode) => {
      cleanup();
      const stdout = buffers.stdout.result();
      const stderr = buffers.stderr.result();
      resolve({
        exitCode: exitCode ?? undefined,
        stdout: redactText(stdout.text),
        stderr: redactText(stderr.text),
        durationMs: Date.now() - startedAt,
        truncated: stdout.truncated || stderr.truncated,
      });
    });
    signal.addEventListener('abort', aborted, { once: true });
    if (signal.aborted) aborted();
  });
}

/** Re-exported from its canonical home so existing callers keep one import. */
export const inheritedEnvironmentKeys = INHERITED_ENVIRONMENT_KEYS;

function boundedEnvironment(additions: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return inheritedEnvironment(process.env, additions);
}

export async function resolveExecutable(
  executable: string,
  environment: NodeJS.ProcessEnv = boundedEnvironment({}),
): Promise<string> {
  for (const candidate of executableCandidates(executable, environment, process.platform)) {
    try {
      // A directory named like the command must not shadow the real binary.
      if (!(await stat(candidate)).isFile()) continue;
      await access(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
      return path.resolve(candidate);
    } catch {
      // Continue searching the explicit PATH snapshot.
    }
  }
  throw new Error(`Executable was not found: ${executable}`);
}

function shellArguments(specification: CommandSpec): readonly string[] {
  const shell = specification.shell;
  if (shell === undefined) return specification.arguments;
  if (shell.dialect === 'cmd') return ['/d', '/s', '/c', shell.command];
  if (shell.dialect === 'powershell' || shell.dialect === 'pwsh')
    return ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', shell.command];
  return ['-c', shell.command];
}

export interface BackgroundLaunchPlan {
  readonly executablePath: string;
  readonly arguments: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
}

/**
 * What the process supervisor needs to start a command in the background.
 *
 * Resolved here rather than in the executor so a backgrounded command gets the
 * same allowlisted environment, the same PATH-snapshot executable lookup and the
 * same shell-dialect argv as one run in the foreground.
 */
export async function prepareBackgroundLaunch(candidate: unknown): Promise<BackgroundLaunchPlan> {
  const specification = commandSpecSchema.parse(candidate);
  if (specification.elevation) throw new Error('ELEVATION_NOT_AVAILABLE');
  if (specification.stdin !== undefined)
    throw new Error('A background command cannot take stdin; use workspace.process write.');
  const environment = boundedEnvironment(specification.environment);
  const executablePath = await resolveExecutable(specification.executable, environment);
  const defined: Record<string, string> = {};
  for (const [key, value] of Object.entries(environment)) {
    if (value !== undefined) defined[key] = value;
  }
  return {
    executablePath,
    arguments: shellArguments(specification),
    environment: defined,
  };
}

/** The launch's report, plus any connection the domain rules refused while it ran. */
function finishedReport(
  launch: CommandLaunch,
  binding: CommandSandboxBinding | undefined,
  startedAtMs: number,
  outcome: { readonly exitCode: number | null; readonly output: string },
): { readonly sandbox?: CommandSandboxReport } {
  if (launch.sandbox === undefined) return {};
  const refused =
    launch.environment === undefined ? [] : (binding?.egress?.refusedSince(startedAtMs) ?? []);
  const blocked = detectSandboxBlock(launch.sandbox, outcome.exitCode, outcome.output);
  if (blocked !== undefined) binding?.onBlocked?.(blocked.kind);
  return {
    sandbox: {
      ...launch.sandbox,
      ...(blocked === undefined ? {} : { blocked }),
      ...(refused.length === 0
        ? {}
        : { refusedConnections: refused.map((entry) => redactText(entry)) }),
    },
  };
}

export async function runCommandSpec(
  candidate: unknown,
  cwd: string,
  signal?: AbortSignal,
  trustedEnvironment: Readonly<Record<string, string>> = {},
  sandbox?: CommandSandboxBinding,
  gitHooks = false,
): Promise<CommandResult> {
  const specification = commandSpecSchema.parse(candidate);
  if (specification.elevation) throw new Error('ELEVATION_NOT_AVAILABLE');
  const rawEnvironment = boundedEnvironment(specification.environment);
  for (const [key, value] of Object.entries(trustedEnvironment)) rawEnvironment[key] = value;
  // A hooked write was already put to its own, fuller check by the caller.
  if (!gitHooks) await guardGitSpawn(specification.executable, specification.arguments, cwd);
  const prepared =
    gitHooks && specification.executable === 'git'
      ? prepareHookedGitSpawn(specification.arguments, rawEnvironment)
      : prepareGitSpawn(
          specification.executable,
          shellArguments(specification),
          cwd,
          rawEnvironment,
          true,
        );
  const environment: NodeJS.ProcessEnv = prepared.environment;
  const launch = await planCommandLaunch(
    {
      executable: specification.executable,
      arguments: prepared.arguments,
      cwd,
      environment,
      declaredEnvironment: specification.environment,
      ...(sandbox === undefined ? {} : { sandbox }),
    },
    resolveExecutable,
  );
  const executablePath = launch.executablePath;
  const executableHash = `sha256:${createHash('sha256')
    .update(await readFile(executablePath))
    .digest('hex')}`;
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  return new Promise((resolve, reject) => {
    const child = spawnFromPath(launch.spawnPath, launch.spawnArguments, {
      cwd,
      env: { ...environment, ...launch.environment },
      shell: false,
      windowsHide: true,
    });
    assertPipedStdio(child);
    // One budget, split between the streams, so a chatty stdout cannot starve
    // the stderr that usually carries the reason a command failed.
    const half = Math.max(1, Math.floor(specification.outputLimitBytes / 2));
    const buffers = {
      stdout: new BoundedOutputBuffer(specification.outputLimitBytes - half),
      stderr: new BoundedOutputBuffer(half),
    };
    let timedOut = false;
    let cancelled = false;
    child.stdout.on('data', (chunk: Buffer) => {
      buffers.stdout.append(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      buffers.stderr.append(chunk);
    });
    if (specification.stdin !== undefined) child.stdin.end(specification.stdin);
    else child.stdin.end();
    let termination: ProcessTerminationHandle | null = null;
    const terminate = (): void => {
      termination ??= terminateProcess(child);
    };
    const timeout = setTimeout(() => {
      timedOut = true;
      terminate();
    }, specification.timeoutMs);
    const aborted = (): void => {
      cancelled = true;
      terminate();
    };
    const cleanup = (): void => {
      clearTimeout(timeout);
      termination?.settle();
      signal?.removeEventListener('abort', aborted);
    };
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('close', (exitCode, closeSignal) => {
      cleanup();
      const stdout = buffers.stdout.result();
      const stderr = buffers.stderr.result();
      resolve({
        executablePath,
        executableHash,
        stdout: redactText(stdout.text),
        stderr: redactText(stderr.text),
        exitCode,
        signal: closeSignal,
        startedAt,
        durationMs: Date.now() - startedAtMs,
        timedOut,
        ...(timedOut ? { timedOutAfterMs: specification.timeoutMs } : {}),
        cancelled,
        truncated: stdout.truncated || stderr.truncated,
        forciblyTerminated: termination?.wasForced() ?? false,
        ...finishedReport(launch, sandbox, startedAtMs, {
          exitCode,
          output: `${stderr.text}\n${stdout.text}`,
        }),
      });
    });
    signal?.addEventListener('abort', aborted, { once: true });
    if (signal?.aborted === true) aborted();
  });
}
