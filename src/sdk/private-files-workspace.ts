import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { isPathInside } from '../core/path-inside';
import {
  ignoreFileLines,
  PrivateFileError,
  PrivateListError,
  privateList,
} from '../core/private-files';
import { createPrivateGuard } from '../core/private-files-guard';
import {
  PRIVATE_LIST_FILES,
  PRIVATE_SETTING_NAME,
  SHIPPED_SECRET_STORE_RULES,
} from '../core/private-files.constants';

import type { PrivateFileGuard, PrivateList, PrivateListSource } from '../core/private-files.types';

function isAbsent(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

/** One list file of one folder, or undefined when there is none. Throws when it cannot be used. */
function readList(root: string, directory: string, fileName: string): PrivateList | undefined {
  const name = directory === '' ? fileName : `${directory}/${fileName}`;
  const absolute = path.join(root, directory, fileName);
  let bytes: Uint8Array;
  try {
    if (!lstatSync(absolute).isDirectory()) bytes = readFileSync(absolute);
    else throw new PrivateListError(name, 'it is a folder');
  } catch (error: unknown) {
    if (isAbsent(error)) return undefined;
    if (error instanceof PrivateListError) throw error;
    throw new PrivateListError(name, 'it cannot be read');
  }
  return privateList(name, directory, ignoreFileLines(name, bytes), 'ignore-file');
}

/** The lists on disk below `workspace`, read when asked and kept for the life of the source. */
export function diskListSource(workspace: string): PrivateListSource {
  const root = path.resolve(workspace);
  const cache = new Map<string, readonly PrivateList[]>();
  return {
    listsIn: (directory) => {
      const known = cache.get(directory);
      if (known !== undefined) return known;
      const lists = PRIVATE_LIST_FILES.flatMap((fileName) => {
        const list = readList(root, directory, fileName);
        return list === undefined ? [] : [list];
      });
      cache.set(directory, lists);
      return lists;
    },
  };
}

/**
 * `source` with the shipped secret stores added at the top. For a file tool while the
 * person has not written a `clawAI.exclude` of their own: it stands for the shipped
 * default's privacy part, named like the setting in an answer.
 */
export function withShippedSecretStores(source: PrivateListSource): PrivateListSource {
  const stores = privateList(PRIVATE_SETTING_NAME, '', SHIPPED_SECRET_STORE_RULES, 'ignore-file');
  return {
    listsIn: (directory) =>
      directory === '' ? [...source.listsIn(directory), stores] : source.listsIn(directory),
  };
}

/** The path as the disk really spells it, from the top; undefined when it is not inside or cannot be resolved. */
function realSpelling(root: string, relative: string): string | undefined {
  let candidate = path.resolve(root, relative);
  for (;;) {
    try {
      const real = realpathSync(candidate);
      const rest = path.relative(candidate, path.resolve(root, relative));
      const full = path.join(real, rest);
      if (!isPathInside(root, full)) return undefined;
      return path.relative(root, full).split(path.sep).join('/');
    } catch (error: unknown) {
      const parent = path.dirname(candidate);
      if (!isAbsent(error) || parent === candidate) return undefined;
      candidate = parent;
    }
  }
}

/**
 * The guard of one workspace. A path is tested as written and as the disk
 * spells it, so a link or a short name cannot get past a list. `exclude` is
 * the user's setting; the lists on disk are read from the workspace itself.
 */
export function workspacePrivateGuard(
  workspace: string,
  exclude: readonly string[] = [],
  source: PrivateListSource = diskListSource(workspace),
): PrivateFileGuard {
  const root = realpathSync(workspace);
  const setting =
    exclude.length === 0 ? undefined : privateList(PRIVATE_SETTING_NAME, '', exclude, 'setting');
  const plain = createPrivateGuard(source, setting);
  const exclusionOf = (target: string, directory = false): string | undefined => {
    const direct = plain.exclusionOf(target, directory);
    if (direct !== undefined) return direct;
    const real = realSpelling(root, path.isAbsolute(target) ? path.relative(root, target) : target);
    return real === undefined || real === '' ? undefined : plain.exclusionOf(real, directory);
  };
  return {
    exclusionOf,
    assertAllowed: (target, directory = false) => {
      const list = exclusionOf(target, directory);
      if (list !== undefined) throw new PrivateFileError(target, list);
    },
  };
}

/**
 * The guard of a sub-agent's folder: its own, and the one of the workspace above it
 * asked about the same path from there, so an ignore file above the folder still counts.
 */
export function folderPrivateGuard(
  workspace: string,
  exclude: readonly string[] = [],
  above?: { readonly workspace: string; readonly folder: string },
): PrivateFileGuard {
  const own = workspacePrivateGuard(workspace, exclude);
  if (above === undefined || above.folder.length === 0) return own;
  const outer = workspacePrivateGuard(above.workspace);
  const fromTop = (target: string): string =>
    path.isAbsolute(target) ? target : `${above.folder}/${target}`;
  const exclusionOf = (target: string, directory = false): string | undefined =>
    own.exclusionOf(target, directory) ?? outer.exclusionOf(fromTop(target), directory);
  return {
    exclusionOf,
    assertAllowed: (target, directory = false) => {
      const list = exclusionOf(target, directory);
      if (list !== undefined) throw new PrivateFileError(target, list);
    },
  };
}
