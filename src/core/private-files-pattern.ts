import {
  PRIVATE_PATTERN_MAX_ALTERNATIVES,
  PRIVATE_PATTERN_MAX_WILDCARDS,
} from './private-files.constants';
import { wildcardMatcher } from './wildcard-matcher';

import type { ParsedClass, PrivatePattern, PrivatePatternOptions } from './private-files.types';
import type { WildcardAtom, WildcardMatcher } from './wildcard-matcher.types';

const SEPARATOR: WildcardAtom = { kind: 'literal', text: '/' };
const ANYTHING: WildcardAtom = { kind: 'any', acrossLines: true };
/** Nothing, or any number of whole folders. */
const ANY_FOLDERS: WildcardAtom = { kind: 'either', branches: [[], [ANYTHING, SEPARATOR]] };

function literals(text: readonly string[]): WildcardAtom[] {
  return text.map((character) => ({ kind: 'literal', text: character }));
}

/** One member of a class, `a` or `a-z`, and where the next one starts. */
function classRange(
  characters: readonly string[],
  start: number,
): { readonly range: readonly [string, string]; readonly end: number } {
  const index = characters[start] === '\\' ? start + 1 : start;
  const character = characters[index] ?? '';
  const last = characters[index + 2];
  return characters[index + 1] === '-' && last !== undefined && last !== ']'
    ? { range: [character, last], end: index + 3 }
    : { range: [character, character], end: index + 1 };
}

/** Reads `[...]` from its opening bracket. Undefined when it never closes. */
function parseClass(characters: readonly string[], start: number): ParsedClass | undefined {
  let index = start + 1;
  const negated = characters[index] === '!' || characters[index] === '^';
  if (negated) index += 1;
  const first = index;
  const ranges: (readonly [string, string])[] = [];
  let named = false;
  while (index < characters.length) {
    const character = characters[index];
    if (character === ']' && index > first) {
      return { atom: named ? undefined : { kind: 'class', negated, ranges }, end: index + 1 };
    }
    if (character === '[' && characters[index + 1] === ':') named = true;
    const { range, end } = classRange(characters, index);
    ranges.push(range);
    index = end;
  }
  return undefined;
}

/**
 * `[id]` is a class in every one of these formats, and also the name of a
 * folder in many web projects. A rule that hides reads it both ways.
 */
function classAtoms(
  characters: readonly string[],
  start: number,
  parsed: ParsedClass,
  negated: boolean,
): WildcardAtom[] {
  if (parsed.atom !== undefined && negated) return [parsed.atom];
  const asClass: WildcardAtom = parsed.atom ?? { kind: 'one' };
  const asText = literals(characters.slice(start, parsed.end));
  return [{ kind: 'either', branches: [[asClass], asText] }];
}

/** One plain character, with a backslash before it taken away, and where the next one starts. */
function literalAtom(
  characters: readonly string[],
  index: number,
): { readonly atom: WildcardAtom; readonly end: number } {
  const character = characters[index] ?? '';
  const escaped = character === '\\' ? characters[index + 1] : undefined;
  return {
    atom: { kind: 'literal', text: escaped ?? character },
    end: index + (escaped === undefined ? 1 : 2),
  };
}

/** The atoms of the text between two slashes. */
function segmentAtoms(segment: string, negated: boolean): WildcardAtom[] {
  const characters = Array.from(segment);
  const atoms: WildcardAtom[] = [];
  let index = 0;
  while (index < characters.length) {
    const character = characters[index] ?? '';
    const parsed = character === '[' ? parseClass(characters, index) : undefined;
    if (parsed !== undefined) {
      atoms.push(...classAtoms(characters, index, parsed, negated));
      index = parsed.end;
    } else if (character === '*') {
      const wide = characters[index + 1] === '*';
      // `private**` crosses folders in the setting's syntax and not in git's.
      atoms.push(wide && !negated ? ANYTHING : { kind: 'segment' });
      while (characters[index] === '*') index += 1;
    } else if (character === '?') {
      atoms.push({ kind: 'one' });
      index += 1;
    } else {
      const { atom, end } = literalAtom(characters, index);
      atoms.push(atom);
      index = end;
    }
  }
  return atoms;
}

function patternAtoms(body: string, options: PrivatePatternOptions): WildcardAtom[] {
  const segments = body.split('/');
  const atoms: WildcardAtom[] = options.anchored ? [] : [ANY_FOLDERS];
  segments.forEach((segment, index) => {
    const isLast = index === segments.length - 1;
    if (segment === '**') {
      // At the end: everything below, but not the folder itself.
      atoms.push(...(isLast ? [{ kind: 'one' } as const, ANYTHING] : [ANY_FOLDERS]));
      return;
    }
    atoms.push(...segmentAtoms(segment, options.negated));
    if (!isLast) atoms.push(SEPARATOR);
  });
  return atoms;
}

/** The longest text every match must contain. */
function requiredText(atoms: readonly WildcardAtom[]): string {
  let longest = '';
  let run = '';
  for (const atom of atoms) {
    run = atom.kind === 'literal' ? run + atom.text : '';
    if (run.length > longest.length) longest = run;
  }
  return longest;
}

function compile(body: string, options: PrivatePatternOptions, folded: boolean): PrivatePattern {
  const atoms = patternAtoms(body, options);
  if (atoms.filter((atom) => atom.kind !== 'literal').length > PRIVATE_PATTERN_MAX_WILDCARDS) {
    throw new Error('a pattern has too many wildcards');
  }
  let matcher: WildcardMatcher | undefined;
  return {
    folded,
    needle: requiredText(atoms),
    matches: (path) => {
      matcher ??= wildcardMatcher(atoms, false);
      return matcher.test(path);
    },
  };
}

/** `private\data` is how a Windows path is typed; git reads the backslash as an escape. */
const WINDOWS_SEPARATOR = /\\(?=[\p{L}\p{N}._-]|$)/gu;

/**
 * Every way a pattern is read. A rule that hides is read generously: as
 * written, in lower case, and with a backslash as a separator. A rule that
 * takes something back counts only as written.
 */
export function compilePattern(body: string, options: PrivatePatternOptions): PrivatePattern[] {
  if (options.negated) return [compile(body, options, false)];
  const readings = new Set([body]);
  const windows = body.replaceAll(WINDOWS_SEPARATOR, '/');
  if (windows !== body) readings.add(windows.endsWith('/') ? windows.slice(0, -1) : windows);
  return [...readings]
    .filter((reading) => reading.length > 0)
    .flatMap((reading) => [
      compile(reading, options, false),
      compile(reading.toLowerCase(), options, true),
    ]);
}

/** `{a,b}` written out, the pattern itself included: a name may hold braces. */
export function expandBraces(pattern: string): string[] {
  const done = new Set([pattern]);
  const waiting = [pattern];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const close = next.indexOf('}');
    const open = close === -1 ? -1 : next.lastIndexOf('{', close);
    if (open === -1) {
      done.add(next);
      continue;
    }
    for (const choice of next.slice(open + 1, close).split(',')) {
      waiting.push(next.slice(0, open) + choice + next.slice(close + 1));
    }
    if (waiting.length + done.size > PRIVATE_PATTERN_MAX_ALTERNATIVES) {
      throw new Error('a pattern has too many alternatives');
    }
  }
  return [...done];
}
