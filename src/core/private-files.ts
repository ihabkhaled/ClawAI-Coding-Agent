/**
 * Which files the person said an AI must not see.
 *
 * Pure: the text of a list goes in, a yes or no about a path comes out. Reading
 * the lists from disk, and following links, is `infrastructure/private-files`.
 */
import { compilePattern, expandBraces } from './private-files-pattern';
import {
  PRIVATE_LIST_MAX_BYTES,
  PRIVATE_LIST_MAX_RULES,
  PRIVATE_PATTERN_MAX_CHARS,
  SIZE_ONLY_EXCLUDES,
} from './private-files.constants';
import { trimTrailing } from './trim-characters';

import type { PrivateList, PrivateListKind, PrivateRule } from './private-files.types';

/** The call named a file the person's own list keeps from the agent. */
export class PrivateFileError extends Error {
  public override readonly name = 'PrivateFileError';

  public constructor(
    public readonly path: string,
    public readonly list: string,
  ) {
    super(
      `${path}: this file is excluded by ${list}. ` +
        'ClawAI does not open, change or send it. Do not try another way; ask the user if you need it.',
    );
  }
}

/** A list exists but cannot be used, so nobody can say which files are private. */
export class PrivateListError extends Error {
  public override readonly name = 'PrivateListError';

  public constructor(list: string, reason: string) {
    super(
      `${list} says which files are private, and it could not be used: ${reason}. ` +
        'No file it covers is opened until that is fixed.',
    );
  }
}

/** Trailing spaces do not count unless the last one is escaped. */
function withoutTrailingSpaces(line: string): string {
  const trimmed = trimTrailing(line, ' \t');
  return trimmed.endsWith('\\') && trimmed.length < line.length ? `${trimmed} ` : trimmed;
}

function ignoreFileRule(line: string): PrivateRule | undefined {
  const text = withoutTrailingSpaces(line);
  if (text.length === 0 || text.startsWith('#')) return undefined;
  const negated = text.startsWith('!');
  const pattern = negated ? text.slice(1) : text;
  const directoryOnly = pattern.endsWith('/');
  const body = trimTrailing(pattern, '/');
  const relative = body.replace(/^(?:\.\/)?\/*/u, '');
  if (relative.length === 0) return undefined;
  const anchored = body.includes('/');
  return { negated, directoryOnly, patterns: compilePattern(relative, { anchored, negated }) };
}

function settingRules(entry: string): PrivateRule[] {
  const pattern = entry.trim();
  if (pattern.length === 0 || SIZE_ONLY_EXCLUDES.has(pattern)) return [];
  return expandBraces(pattern).flatMap((alternative) => {
    const relative = trimTrailing(alternative.replace(/^(?:\.\/)?\/*/u, ''), '/');
    if (relative.length === 0) return [];
    const patterns = compilePattern(relative, { anchored: true, negated: false });
    return [{ negated: false, directoryOnly: false, patterns }];
  });
}

function rulesOf(lines: readonly string[], kind: PrivateListKind): PrivateRule[] {
  const rules: PrivateRule[] = [];
  for (const line of lines) {
    const text = line.normalize('NFC');
    if (text.length > PRIVATE_PATTERN_MAX_CHARS) throw new Error('a line is too long');
    if (kind === 'setting') rules.push(...settingRules(text));
    else {
      const rule = ignoreFileRule(text);
      if (rule !== undefined) rules.push(rule);
    }
    if (rules.length > PRIVATE_LIST_MAX_RULES) throw new Error('it has too many rules');
  }
  return rules;
}

/** A list from its lines. Throws `PrivateListError`; it never drops a rule it cannot read. */
export function privateList(
  name: string,
  base: string,
  lines: readonly string[],
  kind: PrivateListKind,
): PrivateList {
  try {
    return { name, base, rules: rulesOf(lines, kind) };
  } catch (error: unknown) {
    throw new PrivateListError(name, error instanceof Error ? error.message : 'it is not valid');
  }
}

/** The lines of an ignore file, whichever way it was saved. */
export function ignoreFileLines(name: string, bytes: Uint8Array): string[] {
  if (bytes.byteLength > PRIVATE_LIST_MAX_BYTES)
    throw new PrivateListError(name, 'it is too large');
  // Windows PowerShell writes UTF-16; read as UTF-8 it would match nothing and hide nothing.
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  const text = new TextDecoder(encoding).decode(bytes);
  if (text.includes('\0')) throw new PrivateListError(name, 'it is not a text file');
  return text.split(/\r\n|\r|\n/u);
}

function relativeTo(base: string, path: string): string | undefined {
  if (base === '') return path;
  // Windows and macOS open `Packages/A` and `packages/a` alike.
  return path.toLowerCase().startsWith(`${base.toLowerCase()}/`)
    ? path.slice(base.length + 1)
    : undefined;
}

function ruleMatches(rule: PrivateRule, path: string, folded: string, directory: boolean): boolean {
  if (rule.directoryOnly && !directory) return false;
  return rule.patterns.some((pattern) => {
    const value = pattern.folded ? folded : path;
    return value.includes(pattern.needle) && pattern.matches(value);
  });
}

/**
 * Whether this list names exactly `path`, both counted from the same top.
 * Folders above it are the caller's to test first: a file in a private folder
 * is private whatever a later rule says about the file.
 */
export function listNames(list: PrivateList, path: string, directory: boolean): boolean {
  const relative = relativeTo(list.base, path)?.normalize('NFC');
  if (relative === undefined || relative.length === 0) return false;
  const folded = relative.toLowerCase();
  // The last rule that matches decides, so the search runs from the end.
  for (let index = list.rules.length - 1; index >= 0; index -= 1) {
    const rule = list.rules[index];
    if (rule !== undefined && ruleMatches(rule, relative, folded, directory)) return !rule.negated;
  }
  return false;
}

/**
 * The same path as Windows opens it: without the dots and spaces it drops from
 * the end of a name, and without a `:stream` suffix.
 */
export function plainSpelling(path: string): string {
  return path
    .split('/')
    .map((segment) => {
      const colon = segment.indexOf(':');
      return trimTrailing(colon === -1 ? segment : segment.slice(0, colon), '. ');
    })
    .filter((segment) => segment.length > 0)
    .join('/');
}
