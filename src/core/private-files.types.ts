import type { WildcardAtom } from './wildcard-matcher.types';

/**
 * Who wrote a list. `ignore-file` is `.gitignore` syntax; `setting` is the
 * editor's glob syntax, which counts from the workspace folder and has no
 * comments and no way to take a rule back.
 */
export type PrivateListKind = 'ignore-file' | 'setting';

/** One way to read one pattern. */
export interface PrivatePattern {
  /** Compared with the path as written, or with both in lower case. */
  readonly folded: boolean;
  /** Text every matching path contains; most paths are ruled out by it alone. */
  readonly needle: string;
  readonly matches: (path: string) => boolean;
}

export interface PrivateRule {
  /** `!pattern`: takes back what an earlier rule of the same list said. */
  readonly negated: boolean;
  readonly directoryOnly: boolean;
  readonly patterns: readonly PrivatePattern[];
}

export interface PrivateList {
  /** What the person is told: `.clawai/ignore`, `packages/a/.aiexclude`. */
  readonly name: string;
  /** The folder the rules count from, `/`-separated, empty for the top. */
  readonly base: string;
  readonly rules: readonly PrivateRule[];
}

export interface PrivatePatternOptions {
  readonly anchored: boolean;
  readonly negated: boolean;
}

export interface ParsedClass {
  /** Undefined when the class uses a named set (`[[:alpha:]]`), which is not read. */
  readonly atom: WildcardAtom | undefined;
  /** The position after the closing bracket. */
  readonly end: number;
}

/** Where the lists of one folder come from; the editor and the SDK each read their own disk. */
export interface PrivateListSource {
  /** The lists standing in `directory` (`''` is the top), in the order of `PRIVATE_LIST_FILES`. */
  readonly listsIn: (directory: string) => readonly PrivateList[];
}

/** The one question every tool asks before it opens, searches, lists, changes or sends a file. */
export interface PrivateFileGuard {
  /** The name of the list that keeps this path private, or undefined when none does. */
  readonly exclusionOf: (path: string, directory?: boolean) => string | undefined;
  /** Throws `PrivateFileError` when a list keeps this path private. */
  readonly assertAllowed: (path: string, directory?: boolean) => void;
}
