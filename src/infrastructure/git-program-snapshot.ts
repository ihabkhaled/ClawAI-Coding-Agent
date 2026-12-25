import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { namesAProgram, repositoryConfigEntries } from '../core/git-hardening';
import {
  GIT_CLIENT_HOOK_NAMES,
  GIT_DIRECTORY_ENTRY,
  GIT_FINGERPRINT_MAX_FILES,
  GIT_REDIRECTING_CONFIG,
} from '../core/git-hardening.constants';

import { addHookReferences } from './git-hook-references';
import { askGit, repositoryConfigListings, storedModuleDirectories } from './hardened-git';

import type { GitProgramSnapshot } from './git-program-snapshot.types';

/** A path as the file system names it, so one folder has one spelling. */
function realFolder(folder: string): string {
  try {
    return realpathSync.native(folder);
  } catch {
    return path.resolve(folder);
  }
}

function answer(cwd: string, ...args: string[]): string | undefined {
  const finished = askGit(cwd, args, {});
  return finished.status === 0 ? finished.stdout.trim() : undefined;
}

/**
 * The names a baseline for `folder` is kept under: the repository (shared by its
 * work trees) and the folder itself, for one that is not a repository yet.
 */
export function gitProgramKeys(folder: string): string[] {
  const real = realFolder(folder);
  const common = answer(real, 'rev-parse', '--git-common-dir');
  return common === undefined ? [real] : [realFolder(path.resolve(real, common)), real];
}

function hash(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Every file under `folder` but git's samples, by its path from `top`. */
function fileEntries(folder: string, top: string, into: Map<string, string>): void {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      fileEntries(file, top, into);
    } else if (!entry.name.endsWith('.sample')) {
      if (into.size >= GIT_FINGERPRINT_MAX_FILES) {
        throw new Error('Git was not run: the hooks folder holds too many files to check.');
      }
      const stats = statSync(file, { throwIfNoEntry: false });
      const content = stats?.isFile() === true ? hash(readFileSync(file)) : 'unreadable';
      into.set(path.relative(top, file).replaceAll('\\', '/'), `${content}:${String(stats?.mode)}`);
    }
  }
}

function hasClientHook(folder: string): boolean {
  return (
    existsSync(folder) &&
    readdirSync(folder).some((name) => GIT_CLIENT_HOOK_NAMES.has(name.replace(/\.exe$/iu, '')))
  );
}

/** The folder a remote address names on this computer, or undefined for a network one. */
function remoteFolder(address: string, top: string): string | undefined {
  if (address.startsWith('file://')) return fileURLToPath(address);
  // `scheme://`, `transport::address` and `host:path` leave this computer; `C:` is a drive.
  if (/:\/\/|::|^[^/\\]{2,}:/u.test(address)) return undefined;
  return path.resolve(top, address);
}

/**
 * The hooks folder git itself would use for the repository at `cwd`, and its files; with
 * `withCalled`, also what those hooks start, because an unchanged hook can run a changed file.
 */
function hooksOf(cwd: string, top: string, into: Map<string, string>, withCalled = false): boolean {
  const named = answer(cwd, 'rev-parse', '--git-path', 'hooks');
  if (named === undefined) return false;
  const folder = path.resolve(cwd, named);
  fileEntries(folder, top, into);
  // husky's `_` folder only forwards to the scripts beside it.
  if (path.basename(path.dirname(folder)) === '.husky') {
    fileEntries(path.dirname(folder), top, into);
  }
  if (withCalled) addHookReferences(folder, top, into);
  return hasClientHook(folder);
}

/** A remote folder's hooks and config: both run or steer what runs on a push. */
function folderRemote(name: string, folder: string, into: Map<string, string>): void {
  into.set(`remote ${name}`, hash(folder));
  if (!existsSync(folder)) return;
  const config = [path.join(folder, 'config'), path.join(folder, '.git', 'config')].find((file) =>
    existsSync(file),
  );
  if (config !== undefined) into.set(`remote ${name} config`, hash(readFileSync(config)));
  const hooks = new Map<string, string>();
  hooksOf(folder, folder, hooks);
  for (const [file, value] of hooks) into.set(`remote ${name}: ${file}`, value);
}

/**
 * What one repository's config says that runs a program or moves where git works. `prefix` names
 * a submodule's entries apart from the repository's own.
 */
function configEntries(
  listing: string,
  top: string,
  prefix: string,
  into: Map<string, string>,
): boolean {
  let folders = false;
  const seen = new Map<string, string[]>();
  for (const { key, value } of repositoryConfigEntries(listing)) {
    const remote = /^remote\.(.+)\.(?:url|pushurl)$/u.exec(key)?.[1];
    const folder = remote === undefined ? undefined : remoteFolder(value, top);
    if (remote !== undefined && folder !== undefined) {
      folders = true;
      folderRemote(`${prefix}${remote}`, folder, into);
    } else if (
      namesAProgram(key, value) ||
      GIT_REDIRECTING_CONFIG.some((pattern) => pattern.test(key))
    ) {
      seen.set(key, [...(seen.get(key) ?? []), value]);
    }
  }
  for (const [key, values] of seen) into.set(`${prefix}config ${key}`, hash(values.join('\0')));
  return folders;
}

/**
 * Reads, without running anything of the repository's, what a git write in
 * `folder` could run. A folder that is no repository has nothing.
 */
export function gitProgramSnapshot(folder: string): GitProgramSnapshot {
  const cwd = realFolder(folder);
  const entries = new Map<string, string>();
  const named = answer(cwd, 'rev-parse', '--show-toplevel');
  const top = named === undefined ? cwd : realFolder(named);
  let hasHooks = hooksOf(cwd, top, entries, true);
  let hasFolderRemote = false;
  // A `.git` replaced by another repository, or a new one above the folder, is a change too.
  const common = answer(cwd, 'rev-parse', '--git-common-dir');
  if (common !== undefined) {
    entries.set(GIT_DIRECTORY_ENTRY, hash(realFolder(path.resolve(cwd, common))));
  }
  // The first is the folder itself; the rest are its submodules.
  repositoryConfigListings(cwd, [], {}).forEach(({ folder, listing }, index) => {
    const prefix =
      index === 0 ? '' : `module ${path.relative(top, folder).replaceAll('\\', '/')}: `;
    const remotesBase = index === 0 ? top : folder;
    hasFolderRemote = configEntries(listing, remotesBase, prefix, entries) || hasFolderRemote;
  });
  for (const module of storedModuleDirectories(cwd, [], {})) {
    const hooks = path.join(module, 'hooks');
    fileEntries(hooks, top, entries);
    hasHooks = hasClientHook(hooks) || hasHooks;
  }
  return { entries: Object.fromEntries(entries), hasHooks, hasFolderRemote };
}
