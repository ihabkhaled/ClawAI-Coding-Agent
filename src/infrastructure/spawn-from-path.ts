/**
 * `cross-spawn` with the program found by this code, not by it.
 *
 * `cross-spawn` is what runs Windows `.cmd` shims without a shell. It looks the
 * program up itself, working folder first, then hands the bare name on to
 * `cmd.exe`, which looks again. Given a full path from PATH, neither lookup can
 * land in the project, even in a child whose environment lost the protection of
 * `lockExecutableLookup`. Nothing else may import it.
 */
import { statSync } from 'node:fs';
import path from 'node:path';

import spawn from 'cross-spawn';

import { executableCandidates } from '../core/executable-candidates';

import type { ChildProcess, SpawnOptions } from 'node:child_process';

function isFile(candidate: string): boolean {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function namesAPath(executable: string): boolean {
  return path.isAbsolute(executable) || executable.includes('/') || executable.includes('\\');
}

/**
 * The full path of the program `executable` means: a path the caller spelled out
 * is taken from `cwd`; a bare name is looked for on PATH only, and refused when
 * it is not there.
 */
export function trustedExecutable(
  executable: string,
  cwd: string,
  environment: NodeJS.ProcessEnv,
): string {
  if (namesAPath(executable)) return path.resolve(cwd, executable);
  const found = executableCandidates(executable, environment, process.platform).find(isFile);
  if (found !== undefined) return found;
  throw new Error(`Executable ${executable} was not found on PATH.`);
}

export function spawnFromPath(
  executable: string,
  argumentList: readonly string[],
  options: SpawnOptions,
): ChildProcess {
  const cwd = typeof options.cwd === 'string' ? options.cwd : process.cwd();
  const resolved = trustedExecutable(executable, cwd, options.env ?? process.env);
  return spawn(resolved, [...argumentList], options);
}
