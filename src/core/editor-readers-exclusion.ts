import { excludeGlob } from './exclude-glob';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type { ExcludeGlob } from './exclude-glob';

/** The longest rule the settings accept. */
const PATTERN_CHARACTERS = 500;

/** The rules of an ignore file, without its comments and blank lines. */
export function ignoreFilePatterns(text: string): string[] {
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/** A pattern names a file, or a folder with everything below it. */
function expressionsOf(pattern: string): ExcludeGlob[] {
  const named = pattern.replace(/^\.?\//u, '').replace(/\/$/u, '');
  // Letter case never gets a file past a rule: `excludeGlob` ignores it.
  return [named, `${named}/**`].map(excludeGlob);
}

/**
 * Whether a workspace path may be shown to a model: inside the folder, not
 * named like a credential and not excluded. A rule too long to check bars
 * everything, because a rule that is skipped shows what it was meant to hide.
 */
export function shownPathTest(patterns: readonly string[]): (path: string) => boolean {
  if (patterns.some((pattern) => pattern.length > PATTERN_CHARACTERS)) return () => false;
  const barred = patterns.flatMap(expressionsOf);
  return (path) => {
    const normalized = normalizeWorkspacePath(path);
    return isSafeRelativeWorkspacePath(normalized) && !barred.some((rule) => rule.test(normalized));
  };
}
