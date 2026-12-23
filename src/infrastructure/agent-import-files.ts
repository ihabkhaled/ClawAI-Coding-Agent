import { lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  CLAUDE_AGENTS_DIRECTORY,
  CLAUDE_COMMANDS_DIRECTORY,
  CLAUDE_MCP_FILE,
  CLAUDE_SETTINGS_FILES,
  CLAUDE_SKILLS_DIRECTORY,
  GEMINI_COMMANDS_DIRECTORY,
  IMPORT_MAX_FILE_BYTES,
  IMPORT_MAX_FILES_PER_DIRECTORY,
  IMPORT_MAX_MCP_BYTES,
} from '../core/agent-import/agent-import.constants';

import type { ImportScope, ImportSourceFile } from '../core/agent-import/agent-import.types';
import type { Dirent } from 'node:fs';

/** Where the import reads and writes. `userSkillsDir` is absent where the host has no folder of its own. */
export interface ImportRoots {
  readonly projectRoot: string;
  /** The user's home folder, to read the other agents' personal files from. Absent: none are read. */
  readonly homeRoot?: string | undefined;
  /** The folder this host reads the user's own skills from. Absent: nothing user-wide is written. */
  readonly userSkillsDir?: string | undefined;
}

/**
 * What applying and undoing need on top of the roots: a folder that only this
 * machine writes (the extension's own storage, or the user's home), never the
 * repository, because a receipt the repository can ship could name a user's file.
 */
export interface ImportApplyRoots extends ImportRoots {
  readonly receiptDir: string;
}

/** The path as a real directory, or nothing when any step of it is missing or a link. */
export async function realDirectory(
  root: string,
  segments: readonly string[],
): Promise<string | undefined> {
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (!info.isDirectory() || info.isSymbolicLink()) return undefined;
    } catch {
      return undefined;
    }
  }
  return current;
}

/** Creates the folders one step at a time and refuses to pass through a link. */
export async function ensureDirectory(
  root: string,
  segments: readonly string[],
): Promise<string | undefined> {
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (!info.isDirectory() || info.isSymbolicLink()) return undefined;
    } catch {
      await mkdir(current).catch(() => undefined);
      const made = await lstat(current).catch(() => undefined);
      if (made === undefined || !made.isDirectory() || made.isSymbolicLink()) return undefined;
    }
  }
  return current;
}

/** A plain file's text, or nothing when it is a link, not a file, or over the bound. */
export async function readPlainFile(path: string, limit: number): Promise<string | undefined> {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || info.size > limit) return undefined;
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

async function entries(directory: string | undefined): Promise<readonly Dirent[]> {
  if (directory === undefined) return [];
  try {
    const found = await readdir(directory, { withFileTypes: true });
    return found
      .sort((first, second) => first.name.localeCompare(second.name))
      .slice(0, IMPORT_MAX_FILES_PER_DIRECTORY);
  } catch {
    return [];
  }
}

async function collect(
  root: string,
  scope: ImportScope,
  directory: string,
  extension: string,
  out: ImportSourceFile[],
): Promise<void> {
  const segments = directory.split('/');
  const folder = await realDirectory(root, segments);
  for (const entry of await entries(folder)) {
    if (!entry.isFile() || !entry.name.endsWith(extension)) continue;
    const content = await readPlainFile(join(root, ...segments, entry.name), IMPORT_MAX_FILE_BYTES);
    if (content !== undefined) out.push({ scope, path: `${directory}/${entry.name}`, content });
  }
}

async function collectSkills(
  root: string,
  scope: ImportScope,
  out: ImportSourceFile[],
): Promise<void> {
  const segments = CLAUDE_SKILLS_DIRECTORY.split('/');
  const folder = await realDirectory(root, segments);
  for (const entry of await entries(folder)) {
    if (!entry.isDirectory()) continue;
    const content = await readPlainFile(
      join(root, ...segments, entry.name, 'SKILL.md'),
      IMPORT_MAX_FILE_BYTES,
    );
    if (content !== undefined) {
      out.push({ scope, path: `${CLAUDE_SKILLS_DIRECTORY}/${entry.name}/SKILL.md`, content });
    }
  }
}

/**
 * The files another agent left that the import understands: bounded, plain
 * files only, found inside known folders and never through a link.
 */
export async function readImportSources(roots: ImportRoots): Promise<readonly ImportSourceFile[]> {
  const files: ImportSourceFile[] = [];
  const places: readonly [string | undefined, ImportScope][] = [
    [roots.projectRoot, 'project'],
    [roots.homeRoot, 'user'],
  ];
  for (const [root, scope] of places) {
    if (root === undefined) continue;
    await collectSkills(root, scope, files);
    await collect(root, scope, CLAUDE_COMMANDS_DIRECTORY, '.md', files);
    await collect(root, scope, GEMINI_COMMANDS_DIRECTORY, '.toml', files);
    if (scope === 'user') continue;
    await collect(root, scope, CLAUDE_AGENTS_DIRECTORY, '.md', files);
    for (const path of [CLAUDE_MCP_FILE, ...CLAUDE_SETTINGS_FILES]) {
      const limit = path === CLAUDE_MCP_FILE ? IMPORT_MAX_MCP_BYTES : IMPORT_MAX_FILE_BYTES;
      const parent = path.split('/').slice(0, -1);
      if (parent.length > 0 && (await realDirectory(root, parent)) === undefined) continue;
      const content = await readPlainFile(join(root, ...path.split('/')), limit);
      if (content !== undefined) files.push({ scope, path, content });
    }
  }
  return files;
}
