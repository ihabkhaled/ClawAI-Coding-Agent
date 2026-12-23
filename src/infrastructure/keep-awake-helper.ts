import { tmpdir } from 'node:os';
import path from 'node:path';

import { inheritedEnvironment } from '../core/inherited-environment';
import { KEEP_AWAKE_OWNER_VARIABLE, KEEP_AWAKE_WINDOWS_SCRIPT } from '../core/keep-awake.constants';

import { spawnFromPath, trustedExecutable } from './spawn-from-path';

import type { KeepAwakeCommand, KeepAwakeHandle } from './keep-awake-helper.types';

/**
 * The one fixed helper of each system. Nothing from a project, a model or a
 * setting reaches it, and each ends by itself when this process is gone.
 */
export function keepAwakeCommand(
  platform: NodeJS.Platform,
  environment: Readonly<Record<string, string | undefined>>,
  findProgram: (name: string) => string,
): KeepAwakeCommand | undefined {
  if (platform === 'darwin') {
    return {
      executable: '/usr/bin/caffeinate',
      arguments: ['-i', '-w', String(process.pid)],
      endsWithInput: false,
    };
  }
  if (platform === 'win32') {
    return {
      executable: path.win32.join(
        environment.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      ),
      arguments: [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        KEEP_AWAKE_WINDOWS_SCRIPT,
      ],
      endsWithInput: false,
    };
  }
  if (platform !== 'linux') return undefined;
  // `cat` waits on a pipe from this process, so the lock goes when the process does.
  return {
    executable: findProgram('systemd-inhibit'),
    arguments: [
      '--what=idle',
      '--mode=block',
      '--who=ClawAI',
      '--why=An agent run is in progress',
      findProgram('cat'),
    ],
    endsWithInput: true,
  };
}

/** Starts the helper. Throws when the system has none; `ended` tells that it stopped by itself. */
export function startKeepAwake(ended: () => void): KeepAwakeHandle {
  const cwd = tmpdir();
  const environment = inheritedEnvironment(process.env, {
    [KEEP_AWAKE_OWNER_VARIABLE]: String(process.pid),
  });
  const command = keepAwakeCommand(process.platform, process.env, (name) =>
    trustedExecutable(name, cwd, environment),
  );
  if (command === undefined) throw new Error('This system has no keep-awake helper.');
  const child = spawnFromPath(command.executable, command.arguments, {
    cwd,
    env: environment,
    shell: false,
    stdio: [command.endsWithInput ? 'pipe' : 'ignore', 'ignore', 'ignore'],
    windowsHide: true,
  });
  let finished = false;
  const stopped = (): void => {
    if (finished) return;
    finished = true;
    ended();
  };
  child.once('error', stopped);
  child.once('exit', stopped);
  // The pipe breaks when the helper ends first; `exit` already reports that.
  child.stdin?.on('error', () => undefined);
  return {
    release: () => {
      if (finished) return;
      finished = true;
      child.stdin?.end();
      child.kill();
    },
  };
}
