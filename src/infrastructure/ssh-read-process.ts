import { homedir } from 'node:os';
import path from 'node:path';

import { BoundedOutputBuffer } from '../core/bounded-output';
import { inheritedEnvironment } from '../core/inherited-environment';
import { isPathInside } from '../core/path-inside';
import { SSH_OUTPUT_LIMIT_BYTES, SSH_TIMEOUT_MS } from '../core/ssh-read.constants';

import { terminateProcess } from './process-terminator';
import { spawnFromPath, trustedExecutable } from './spawn-from-path';

import type { ProcessTerminationHandle } from './process-terminator.types';
import type { SshProcessResult } from './ssh-read.types';
import type { Buffer } from 'node:buffer';
import type { ChildProcess } from 'node:child_process';

function collect(child: ChildProcess, signal: AbortSignal | undefined): Promise<SshProcessResult> {
  const stdout = new BoundedOutputBuffer(SSH_OUTPUT_LIMIT_BYTES);
  const stderr = new BoundedOutputBuffer(SSH_OUTPUT_LIMIT_BYTES / 8);
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout.append(chunk);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr.append(chunk);
  });
  return new Promise((resolve, reject) => {
    let timedOut = false;
    let termination: ProcessTerminationHandle | undefined;
    const terminate = (): void => {
      termination ??= terminateProcess(child);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, SSH_TIMEOUT_MS);
    const cleanup = (): void => {
      clearTimeout(timer);
      termination?.settle();
      signal?.removeEventListener('abort', terminate);
    };
    signal?.addEventListener('abort', terminate, { once: true });
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('close', (exitCode) => {
      cleanup();
      if (signal?.aborted === true) {
        reject(new Error('SSH call cancelled.'));
        return;
      }
      const out = stdout.result();
      resolve({
        exitCode,
        stdout: out.text,
        stderr: stderr.result().text,
        truncated: out.truncated,
        timedOut,
      });
    });
  });
}

/**
 * Runs the real `ssh`: found on PATH and never in a workspace, with no shell,
 * an environment built from nothing (so no agent socket and no askpass
 * program), no input, a time limit and bounded output.
 */
export async function runSshProcess(
  argumentList: readonly string[],
  signal: AbortSignal | undefined,
  workspaceRoots: readonly string[],
): Promise<SshProcessResult> {
  const cwd = homedir();
  const environment = inheritedEnvironment(process.env);
  const executable = trustedExecutable('ssh', cwd, environment);
  if (workspaceRoots.some((root) => isPathInside(path.resolve(root), executable))) {
    throw new Error('The ssh on PATH is inside a workspace folder.');
  }
  if (signal?.aborted === true) throw new Error('SSH call cancelled.');
  return collect(
    spawnFromPath(executable, argumentList, {
      cwd,
      env: environment,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
    signal,
  );
}
