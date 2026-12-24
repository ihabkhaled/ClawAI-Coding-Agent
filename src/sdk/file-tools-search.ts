import { lstatSync, openSync, readSync, closeSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { searchWith } from '../core/time-limited';
import { containedPath } from '../core/workspace-containment';

import {
  compileGlob,
  optionalFlag,
  optionalText,
  requireText,
  workspaceRelative,
} from './file-tools-args';
import { assertSafeRegex } from './file-tools-pattern';
import { createSlicer } from './file-tools-slice';
import {
  FILE_BINARY_SNIFF_BYTES,
  FILE_GLOB_MAX_RESULTS,
  FILE_IGNORED_DIRECTORIES,
  FILE_PATTERN_MAX_CHARS,
  FILE_SEARCH_LINE_CHARS,
  FILE_SEARCH_MAX_FILE_BYTES,
  FILE_SEARCH_MAX_MATCHES,
  FILE_SEARCH_MULTILINE_EXCERPT_CHARS,
  FILE_SEARCH_MULTILINE_FILE_CHARS,
  FILE_SEARCH_REGEX_LINE_CHARS,
  FILE_WALK_BUDGET_MS,
  FILE_WALK_MAX_ENTRIES,
} from './file-tools.constants';

import type { ToolLimitValues } from '../core/tool-limits.types';
import type { WildcardMatcher } from '../core/wildcard-matcher.types';
import type {
  FileSearchMatch,
  FileToolArguments,
  LineSearch,
  WalkBounds,
  WalkState,
  WalkedFile,
} from './file-tools.types';

/** Whether the start of a file contains a NUL byte, which text never does. */
export function isBinaryFile(absolute: string): boolean {
  const descriptor = openSync(absolute, 'r');
  try {
    const buffer = Buffer.alloc(FILE_BINARY_SNIFF_BYTES);
    const read = readSync(descriptor, buffer, 0, FILE_BINARY_SNIFF_BYTES, 0);
    return buffer.subarray(0, read).includes(0);
  } finally {
    closeSync(descriptor);
  }
}

/** The walk's own default stays 8 s unless the caller supplies limits (the editor's table says 20 s). */
function newBounds(limits?: ToolLimitValues): WalkBounds {
  const budget = limits?.searchTimeoutMs ?? FILE_WALK_BUDGET_MS;
  return { deadline: Date.now() + budget, maxEntries: FILE_WALK_MAX_ENTRIES };
}

/**
 * The regular files under `start`, in name order.
 *
 * Symbolic links are neither followed nor reported, so a link inside the
 * workspace cannot lead a walk outside it. Ignored directories are never
 * entered. The walk stops, and says so in `state`, when it runs out of time or
 * entries, so an enormous tree returns what it has instead of hanging.
 */
function* walkFiles(
  root: string,
  start: string,
  state: WalkState,
  bounds: WalkBounds,
): Generator<WalkedFile> {
  const names = readdirSync(start, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of names) {
    state.visited += 1;
    if (state.visited > bounds.maxEntries || Date.now() > bounds.deadline) {
      state.timedOut = true;
      return;
    }
    const absolute = path.join(start, entry.name);
    if (entry.isDirectory() && !FILE_IGNORED_DIRECTORIES.has(entry.name)) {
      yield* walkFiles(root, absolute, state, bounds);
      if (state.timedOut) return;
    } else if (entry.isFile()) {
      yield {
        absolute,
        relative: workspaceRelative(root, absolute),
        size: lstatSync(absolute).size,
      };
    }
  }
}

interface SearchScope {
  readonly root: string;
  readonly base: string;
  readonly baseRelative: string;
  readonly files: Generator<WalkedFile>;
  readonly state: WalkState;
}

function searchScope(
  operation: string,
  args: FileToolArguments,
  workspace: string,
  root: string,
  limits?: ToolLimitValues,
): SearchScope {
  const requested = optionalText(operation, args, 'path');
  const base = containedPath(
    workspace,
    requested === undefined || requested === '' ? '.' : requested,
  );
  const stats = lstatSync(base, { throwIfNoEntry: false });
  if (stats === undefined) {
    throw new Error(`workspace.file ${operation}: "path" ${requested ?? '.'} does not exist.`);
  }
  const state: WalkState = { timedOut: false, visited: 0 };
  const single = function* (): Generator<WalkedFile> {
    yield { absolute: base, relative: workspaceRelative(root, base), size: stats.size };
  };
  return {
    root,
    base,
    baseRelative: workspaceRelative(root, base),
    files: stats.isDirectory() ? walkFiles(root, base, state, newBounds(limits)) : single(),
    state,
  };
}

/** Matches a glob against the path relative to the searched directory. */
function relativeToBase(scope: SearchScope, file: WalkedFile): string {
  return file.absolute === scope.base
    ? path.basename(file.absolute)
    : workspaceRelative(scope.base, file.absolute);
}

/** Files whose path matches `pattern`, at most the glob cap (500 by default), in name order. */
export async function globFiles(
  args: FileToolArguments,
  workspace: string,
  root: string,
  signal?: AbortSignal,
  limits?: ToolLimitValues,
): Promise<Record<string, unknown>> {
  const pattern = requireText('glob', args, 'pattern');
  const matcher = compileGlob('glob', 'pattern', pattern);
  const scope = searchScope('glob', args, workspace, root, limits);
  const maxResults = limits?.globMaxResults ?? FILE_GLOB_MAX_RESULTS;
  const paths: string[] = [];
  const tick = createSlicer(signal);
  let truncated = false;
  for (const file of scope.files) {
    await tick();
    if (!matcher.test(relativeToBase(scope, file))) continue;
    if (paths.length >= maxResults) {
      truncated = true;
      break;
    }
    paths.push(file.relative);
  }
  return {
    pattern,
    paths,
    truncated: truncated || scope.state.timedOut,
    ...(truncated ? { hint: 'More files match. Narrow the pattern or the path.' } : {}),
  };
}

/** Absent or explicitly empty. */
function isEmptyText(value: string | undefined): boolean {
  return value === undefined || value === '';
}

/** `i` unless `caseSensitive`, always `u`, and `s` (dot crosses lines) under `multiline`. */
function searchFlags(caseSensitive: boolean, multiline: boolean): string {
  return `${caseSensitive ? '' : 'i'}u${multiline ? 's' : ''}`;
}

/** The regular expression itself, named so an invalid one is reported, not thrown raw. */
function compiledMatcher(body: string, flags: string, isRegex: boolean): LineSearch {
  try {
    return { matcher: new RegExp(body, flags), isRegex };
  } catch {
    throw new Error('workspace.file search: "regex" is not a valid regular expression.');
  }
}

/** How a search decides a line matches. `multiline` lets `.` cross line breaks. */
function lineMatcher(args: FileToolArguments, multiline: boolean): LineSearch {
  const query = optionalText('search', args, 'query');
  const regex = optionalText('search', args, 'regex');
  if (isEmptyText(query) === isEmptyText(regex)) {
    throw new Error('workspace.file search requires exactly one of "query" (literal) or "regex".');
  }
  const isRegex = !isEmptyText(regex);
  const source = regex ?? query ?? '';
  if (isRegex) assertSafeRegex('search', source);
  if (source.length > FILE_PATTERN_MAX_CHARS) {
    throw new Error(
      `workspace.file search: the pattern is longer than ${String(FILE_PATTERN_MAX_CHARS)} characters.`,
    );
  }
  const flags = searchFlags(optionalFlag('search', args, 'caseSensitive') === true, multiline);
  const body = regex ?? source.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
  return compiledMatcher(body, flags, isRegex);
}

/** The part of a matching line worth showing: the start, or a window around a late match. */
function excerpt(line: string, index: number): string {
  const clean = line.endsWith('\r') ? line.slice(0, -1) : line;
  const from = index > FILE_SEARCH_LINE_CHARS - 50 ? index - 50 : 0;
  return clean.slice(from, from + FILE_SEARCH_LINE_CHARS);
}

function matchesIn(file: WalkedFile, search: LineSearch, room: number): FileSearchMatch[] {
  const { matcher, isRegex } = search;
  const found: FileSearchMatch[] = [];
  const lines = readFileSync(file.absolute, 'utf8').split('\n');
  // The model wrote the pattern: it may take forever on one of these lines.
  return searchWith(isRegex, () => {
    for (let index = 0; index < lines.length && found.length < room; index += 1) {
      const line = (lines[index] ?? '').slice(0, FILE_SEARCH_REGEX_LINE_CHARS);
      const hit = matcher.exec(line);
      if (hit !== null) {
        found.push({ path: file.relative, line: index + 1, text: excerpt(line, hit.index) });
      }
    }
    return found;
  });
}

/** The line a character offset falls on, counting from 1. */
function lineOfOffset(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/**
 * `multiline: true`: the pattern is tested against the whole file instead of
 * one line at a time, so a match that spans a line break (a wrapped function
 * signature) is found. The file is cut to a bound before matching, and each
 * excerpt is cut to a bound after, so one huge match cannot grow the result.
 */
function matchesInMultiline(file: WalkedFile, search: LineSearch, room: number): FileSearchMatch[] {
  const { matcher, isRegex } = search;
  const found: FileSearchMatch[] = [];
  const text = readFileSync(file.absolute, 'utf8').slice(0, FILE_SEARCH_MULTILINE_FILE_CHARS);
  const global = new RegExp(
    matcher.source,
    matcher.flags.includes('g') ? matcher.flags : `${matcher.flags}g`,
  );
  return searchWith(isRegex, () => {
    let hit = global.exec(text);
    while (hit !== null && found.length < room) {
      found.push({
        path: file.relative,
        line: lineOfOffset(text, hit.index),
        text: text.slice(hit.index, hit.index + FILE_SEARCH_MULTILINE_EXCERPT_CHARS),
      });
      if (hit[0].length === 0) global.lastIndex += 1;
      hit = global.exec(text);
    }
    return found;
  });
}

/** An `include`/`exclude` glob, compiled only when the model sent a non-empty one. */
function optionalGlob(
  operation: string,
  argument: string,
  args: FileToolArguments,
): WildcardMatcher | undefined {
  const text = optionalText(operation, args, argument);
  return text === undefined || text === '' ? undefined : compileGlob(operation, argument, text);
}

/** Whether `relative` is out of scope: outside `include`, or inside `exclude`. */
function isOutOfScope(
  relative: string,
  include: WildcardMatcher | undefined,
  exclude: WildcardMatcher | undefined,
): boolean {
  if (include !== undefined && !include.test(relative)) return true;
  return exclude?.test(relative) === true;
}

/** The match cap and the biggest file a search opens: the caller's limits, else the SDK's own. */
function searchCaps(limits?: ToolLimitValues): { maxMatches: number; maxFileBytes: number } {
  return {
    maxMatches: limits?.searchMaxMatches ?? FILE_SEARCH_MAX_MATCHES,
    maxFileBytes: limits?.searchMaxFileBytes ?? FILE_SEARCH_MAX_FILE_BYTES,
  };
}

/** Literal or regular-expression search over text files, bounded in matches and time. */
export async function searchFiles(
  args: FileToolArguments,
  workspace: string,
  root: string,
  signal?: AbortSignal,
  limits?: ToolLimitValues,
): Promise<Record<string, unknown>> {
  const multiline = optionalFlag('search', args, 'multiline') === true;
  const search = lineMatcher(args, multiline);
  const include = optionalGlob('search', 'include', args);
  const exclude = optionalGlob('search', 'exclude', args);
  const scope = searchScope('search', args, workspace, root, limits);
  const { maxMatches, maxFileBytes } = searchCaps(limits);
  const matches: FileSearchMatch[] = [];
  let scanned = 0;
  let skipped = 0;
  const tick = createSlicer(signal);
  let truncated = false;
  for (const file of scope.files) {
    await tick();
    if (isOutOfScope(relativeToBase(scope, file), include, exclude)) continue;
    if (file.size > maxFileBytes || isBinaryFile(file.absolute)) {
      skipped += 1;
      continue;
    }
    scanned += 1;
    const room = maxMatches + 1 - matches.length;
    const hits = multiline ? matchesInMultiline(file, search, room) : matchesIn(file, search, room);
    matches.push(...hits);
    if (matches.length > maxMatches) {
      truncated = true;
      matches.length = maxMatches;
      break;
    }
  }
  return {
    matches,
    truncated,
    filesScanned: scanned,
    filesSkipped: skipped,
    ...(scope.state.timedOut ? { timedOut: true } : {}),
    ...(truncated
      ? { hint: 'More matches exist. Narrow "path", "include" or "exclude", or refine the query.' }
      : {}),
  };
}
