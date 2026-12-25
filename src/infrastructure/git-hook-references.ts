import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { GIT_CLIENT_HOOK_NAMES, GIT_FINGERPRINT_MAX_FILES } from '../core/git-hardening.constants';
import { hookReferences } from '../core/hook-references';
import {
  GIT_CALLED_BY_HOOKS_PREFIX,
  LEFTHOOK_CONFIG_FILES,
  LEFTHOOK_SCRIPT_FOLDERS,
  LINT_STAGED_CONFIG_FILES,
} from '../core/hook-references.constants';
import { isPathInside } from '../core/path-inside';

import type { HookFileReference, HookReferences } from '../core/hook-references.types';
import type { HookReferenceWalk } from './git-hook-references.types';

function hash(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

function record(walk: HookReferenceWalk, name: string, value: Buffer | string): void {
  if (walk.entries.size >= GIT_FINGERPRINT_MAX_FILES) {
    throw new Error('Git was not run: the hooks name too many files to check.');
  }
  walk.entries.set(`${GIT_CALLED_BY_HOOKS_PREFIX}${name}`, hash(value));
}

function isFile(file: string): boolean {
  return statSync(file, { throwIfNoEntry: false })?.isFile() === true;
}

/** The repository file a reference means, but never git's own or an installed tool's. */
function resolveFile(walk: HookReferenceWalk, reference: HookFileReference): string | undefined {
  const endings = reference.viaNode ? ['', '.js', '.cjs', '.mjs', '/index.js'] : [''];
  for (const ending of endings) {
    const file = path.resolve(walk.top, `${reference.path}${ending}`);
    const parts = path.relative(walk.top, file).split(path.sep);
    const excluded = parts.includes('.git') || parts.includes('node_modules');
    if (!excluded && isPathInside(walk.top, file) && isFile(file)) return file;
  }
  return undefined;
}

function recordFile(walk: HookReferenceWalk, file: string): void {
  record(walk, path.relative(walk.top, file).replaceAll('\\', '/'), readFileSync(file));
}

function packageScript(walk: HookReferenceWalk, name: string): string | undefined {
  const scripts = walk.manifest.scripts;
  const value: unknown =
    typeof scripts === 'object' && scripts !== null && Object.hasOwn(scripts, name)
      ? (scripts as Readonly<Record<string, unknown>>)[name]
      : undefined;
  return typeof value === 'string' ? value : undefined;
}

/** Records what `found` names, following package.json scripts but not other files' text. */
function follow(walk: HookReferenceWalk, found: HookReferences): void {
  walk.lintStaged ||= found.lintStaged;
  walk.lefthook ||= found.lefthook;
  for (const reference of found.files) {
    const file = resolveFile(walk, reference);
    if (file !== undefined) recordFile(walk, file);
  }
  for (const name of found.scripts.flatMap((script) => [`pre${script}`, script, `post${script}`])) {
    if (walk.seenScripts.has(name)) continue;
    walk.seenScripts.add(name);
    const command = packageScript(walk, name);
    if (command === undefined) continue;
    record(walk, `package.json script "${name}"`, command);
    follow(walk, hookReferences(command, '.'));
  }
}

/** A tool's settings file: fingerprinted whole, and what it names is followed. */
function followConfig(walk: HookReferenceWalk, name: string): void {
  const file = path.join(walk.top, name);
  if (!isFile(file)) return;
  recordFile(walk, file);
  follow(walk, hookReferences(readFileSync(file, 'utf8'), '.'));
}

function folderFiles(folder: string): string[] {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    return entry.isDirectory() ? folderFiles(file) : [file];
  });
}

function followLintStaged(walk: HookReferenceWalk): void {
  const settings = walk.manifest['lint-staged'];
  if (settings !== undefined) {
    const text = JSON.stringify(settings, undefined, 1);
    record(walk, 'package.json "lint-staged"', text);
    follow(walk, hookReferences(text, '.'));
  }
  for (const name of LINT_STAGED_CONFIG_FILES) followConfig(walk, name);
}

function followLefthook(walk: HookReferenceWalk): void {
  for (const name of LEFTHOOK_CONFIG_FILES) followConfig(walk, name);
  for (const folder of LEFTHOOK_SCRIPT_FOLDERS) {
    for (const file of folderFiles(path.join(walk.top, folder))) recordFile(walk, file);
  }
}

function readManifest(top: string): Readonly<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path.join(top, 'package.json'), 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
  } catch {
    // No package.json, or a broken one: npm would run none of its scripts either.
    return {};
  }
}

/** The scripts git starts from the hooks folder, and husky's own beside `_`. */
function hookFiles(hooksFolder: string): string[] {
  const folders = [hooksFolder];
  if (path.basename(path.dirname(hooksFolder)) === '.husky') {
    folders.push(path.dirname(hooksFolder));
  }
  return folders.flatMap((folder) =>
    [...GIT_CLIENT_HOOK_NAMES].map((name) => path.join(folder, name)).filter(isFile),
  );
}

/**
 * Adds to `entries` every repository file and setting the hooks in `hooksFolder`
 * name. Nothing is run; what a named script itself starts is not read.
 */
export function addHookReferences(
  hooksFolder: string,
  top: string,
  entries: Map<string, string>,
): void {
  const walk: HookReferenceWalk = {
    top,
    entries,
    manifest: readManifest(top),
    seenScripts: new Set(),
    lintStaged: false,
    lefthook: false,
  };
  for (const hook of hookFiles(hooksFolder)) {
    const ownFolder = path.relative(top, path.dirname(hook)).replaceAll('\\', '/') || '.';
    follow(walk, hookReferences(readFileSync(hook, 'utf8'), ownFolder));
  }
  // lefthook's settings may be what starts lint-staged, so that is asked about again.
  const lintStaged = walk.lintStaged;
  if (lintStaged) followLintStaged(walk);
  if (walk.lefthook) followLefthook(walk);
  if (!lintStaged && walk.lintStaged) followLintStaged(walk);
}
