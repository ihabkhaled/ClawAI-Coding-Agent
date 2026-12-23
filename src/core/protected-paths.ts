import { z } from 'zod';

import { globMatches } from './glob-match';
import {
  PROTECTED_DIRECTORIES,
  PROTECTED_NAME_PREFIXES,
  PROTECTED_NAME_SUFFIXES,
  PROTECTED_NAMES,
  PROTECTED_PATH_MAX_EXTRA,
  PROTECTED_PATH_MAX_PATTERN_CHARS,
  PROTECTED_SHORT_NAME,
  SHORT_NAME,
} from './protected-paths.constants';
import { trimTrailing } from './trim-characters';

import type { ProtectedPathPorts, ShortNameRule } from './protected-paths.types';

const ABSOLUTE = /^(?:[\\/]|[a-z]:[\\/])/iu;

/**
 * The user's own additions. An unusable entry is dropped on its own, so one
 * mistake never switches the other entries off.
 */
export const protectedPathListSchema = z.array(z.unknown()).transform((entries) =>
  entries
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry.length <= PROTECTED_PATH_MAX_PATTERN_CHARS)
    .slice(0, PROTECTED_PATH_MAX_EXTRA),
);

/**
 * One path segment in the spelling the file system would resolve it to: a
 * stream suffix (`x:stream`) names the file itself, and Windows drops trailing
 * dots and spaces.
 */
function foldSegment(segment: string): string {
  const spaced = trimTrailing(segment, ' ');
  if (spaced === '.' || spaced === '..') return spaced;
  const colon = segment.indexOf(':');
  return trimTrailing(colon === -1 ? segment : segment.slice(0, colon), '. ');
}

/**
 * The segments of a path, folded: case, look-alike and invisible characters
 * that some file systems ignore, and both separators. Folding only ever makes
 * two spellings equal, so a mistake here asks once too often.
 */
function foldedSegments(raw: string): string[] {
  return raw
    .normalize('NFKC')
    .replaceAll(/[\p{Cf}\p{Cc}]/gu, '')
    .toLowerCase()
    .replaceAll('\\', '/')
    .split('/')
    .map(foldSegment)
    .filter((segment) => segment !== '' && segment !== '.');
}

/** The segments with each `..` taking away the one before it. */
function collapsed(segments: readonly string[]): string[] {
  const kept: string[] = [];
  for (const segment of segments) {
    if (segment === '..') kept.pop();
    else kept.push(segment);
  }
  return kept;
}

/** Whether `segments`, from `start`, is the folder, is below it, or stops on the way into it. */
function entersDirectory(
  segments: readonly string[],
  start: number,
  directory: readonly string[],
): boolean {
  return directory.every(
    (name, offset) => start + offset >= segments.length || segments[start + offset] === name,
  );
}

function isProtectedName(name: string, shortNames: ShortNameRule): boolean {
  return (
    PROTECTED_NAMES.has(name) ||
    PROTECTED_NAME_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
    PROTECTED_NAME_SUFFIXES.some((suffix) => name.endsWith(suffix)) ||
    (shortNames === 'any' ? SHORT_NAME : PROTECTED_SHORT_NAME).test(name)
  );
}

function matchesBuiltIn(segments: readonly string[], shortNames: ShortNameRule): boolean {
  return segments.some(
    (name, index) =>
      isProtectedName(name, shortNames) ||
      PROTECTED_DIRECTORIES.some((directory) => entersDirectory(segments, index, directory)),
  );
}

/** A name matches at any depth; a pattern with a slash matches from the root, and everything below it. */
function matchesExtra(segments: readonly string[], pattern: string): boolean {
  const slashed = trimTrailing(
    pattern
      .normalize('NFKC')
      .replaceAll('\\', '/')
      .replace(/^(?:\.?\/)+/u, ''),
    '/',
  );
  if (slashed === '') return false;
  if (!slashed.includes('/')) return segments.some((name) => globMatches(slashed, name));
  const value = segments.join('/');
  const spellings = slashed.startsWith('**/') ? [slashed, slashed.slice(3)] : [slashed];
  return spellings.some((glob) => globMatches(glob, value) || globMatches(`${glob}/*`, value));
}

/**
 * Whether a write to this path must always be asked about.
 *
 * `extra` holds the user's additions and can only add. The path is judged both
 * as written and with `..` resolved, because a link in the middle can make
 * either one the real target.
 */
export function isProtectedPath(
  raw: string,
  extra: readonly string[] = [],
  shortNames: ShortNameRule = 'any',
): boolean {
  const segments = foldedSegments(raw);
  const views = [segments.filter((segment) => segment !== '..'), collapsed(segments)];
  return views.some(
    (view) =>
      matchesBuiltIn(view, shortNames) || extra.some((pattern) => matchesExtra(view, pattern)),
  );
}

/** Whether a path names a package manifest, in any spelling. */
export function isPackageManifest(raw: string): boolean {
  return collapsed(foldedSegments(raw)).at(-1) === 'package.json';
}

/**
 * Every spelling of a path worth judging: as written, and as the disk sees it.
 *
 * An absolute path is judged as the disk sees it when that is known. The folders
 * above the workspace are not the call's doing: a workspace that itself lives
 * under `.claude/worktrees` would otherwise be protected as a whole.
 */
export function pathSpellings(
  path: string,
  rootKey: string | undefined,
  ports: ProtectedPathPorts,
): readonly string[] {
  const landed = ports.landing?.(rootKey, path) ?? [];
  return ABSOLUTE.test(path) && landed.length > 0 ? landed : [path, ...landed];
}
