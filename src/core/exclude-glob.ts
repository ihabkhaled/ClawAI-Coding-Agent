import { compilePattern, expandBraces } from './private-files-pattern';
import { PRIVATE_PATTERN_MAX_CHARS } from './private-files.constants';
import { trimTrailing } from './trim-characters';

import type { PrivatePattern } from './private-files.types';

/** One pattern of an exclude list, ready to test paths. */
export interface ExcludeGlob {
  readonly test: (path: string) => boolean;
}

/** A rule that cannot be checked bars everything: a rule that is skipped shows what it was meant to hide. */
const BARS_EVERYTHING: ExcludeGlob = { test: () => true };

function matchesAny(patterns: readonly PrivatePattern[], path: string): boolean {
  const written = path.replaceAll('\\', '/').normalize('NFC');
  const folded = written.toLowerCase();
  return patterns.some((pattern) => {
    const value = pattern.folded ? folded : written;
    return value.includes(pattern.needle) && pattern.matches(value);
  });
}

/**
 * The one reader of an exclude pattern: `clawAI.exclude`, a repository's additions, an
 * ignore file's lines and the defaults all go through here, so the same line means the
 * same files in context, merge conflicts, diagrams, inline completion and the readers.
 *
 * It counts from the workspace folder (`*` stays inside a folder, `**` crosses folders,
 * `?` is one character, `[a-z]` a class, `{a,b}` either), ignores letter case because
 * Windows and macOS open `Src` and `src` alike, and runs in time proportional to the
 * pattern times the path: a repository can write a pattern, so a pattern must not be
 * able to hang the editor. A pattern too long or too complex to check bars everything.
 */
export function excludeGlob(glob: string): ExcludeGlob {
  if (glob.length > PRIVATE_PATTERN_MAX_CHARS) return BARS_EVERYTHING;
  try {
    const patterns = expandBraces(glob.trim()).flatMap((alternative) => {
      const relative = trimTrailing(alternative.replace(/^(?:\.\/)?\/*/u, ''), '/');
      if (relative.length === 0) return [];
      return compilePattern(relative.normalize('NFC'), { anchored: true, negated: false });
    });
    return { test: (path) => matchesAny(patterns, path) };
  } catch {
    return BARS_EVERYTHING;
  }
}
