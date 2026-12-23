/**
 * The one enforcement point of the private-file lists, in pure form.
 *
 * A tool gives the path it was asked for and gets back the list that keeps it
 * private. Every spelling a file system treats as the same file is tested:
 * `..` and `.` folders, both separators, trailing dots and spaces, `:stream`
 * suffixes and letter case. Where a list lives is the caller's: it supplies
 * the lists of each folder through a `PrivateListSource`.
 */
import { listNames, plainSpelling, PrivateFileError } from './private-files';

import type { PrivateFileGuard, PrivateList, PrivateListSource } from './private-files.types';

/**
 * The folders of a path, written plainly; undefined when it climbs out of the
 * top. Such a path is refused by the workspace containment check, not here.
 */
export function privatePathSegments(path: string): string[] | undefined {
  const segments: string[] = [];
  for (const part of path.normalize('NFC').replaceAll('\\', '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (segments.pop() === undefined) return undefined;
    } else segments.push(part);
  }
  return segments;
}

/** The lists that can speak about `segments`: those standing in a folder above it. */
function listsAbove(source: PrivateListSource, segments: readonly string[]): PrivateList[] {
  const lists: PrivateList[] = [];
  for (let depth = 0; depth < segments.length; depth += 1) {
    lists.push(...source.listsIn(segments.slice(0, depth).join('/')));
  }
  return lists;
}

/** Whether any folder on the way, or the path itself, is named by one of the lists. */
function namingList(
  lists: readonly PrivateList[],
  segments: readonly string[],
  directory: boolean,
): string | undefined {
  for (let end = 1; end <= segments.length; end += 1) {
    const prefix = segments.slice(0, end).join('/');
    const isFolder = end < segments.length || directory;
    const hit = lists.find((list) => listNames(list, prefix, isFolder));
    if (hit !== undefined) return hit.name;
  }
  return undefined;
}

/**
 * A guard over the lists the source gives, plus an optional list that counts
 * from the top (the user's `exclude` setting). A path is private when any list
 * names it; a rule that takes something back works only inside its own list.
 */
export function createPrivateGuard(
  source: PrivateListSource,
  setting?: PrivateList,
): PrivateFileGuard {
  const exclusionOf = (path: string, directory = false): string | undefined => {
    const segments = privatePathSegments(path);
    if (segments === undefined || segments.length === 0) return undefined;
    const plain = privatePathSegments(plainSpelling(segments.join('/'))) ?? segments;
    const spellings = plain.join('/') === segments.join('/') ? [segments] : [segments, plain];
    for (const spelling of spellings) {
      const lists = [...listsAbove(source, spelling), ...(setting === undefined ? [] : [setting])];
      const found = namingList(lists, spelling, directory);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return {
    exclusionOf,
    assertAllowed: (path, directory = false) => {
      const list = exclusionOf(path, directory);
      if (list !== undefined) throw new PrivateFileError(path, list);
    },
  };
}
