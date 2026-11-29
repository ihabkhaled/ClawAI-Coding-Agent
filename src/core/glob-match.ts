import { wildcardMatcher } from './wildcard-matcher';

/**
 * Whether a `*` glob matches the whole value, ignoring case.
 *
 * `*` is the only wildcard and it crosses everything. A pattern from a project
 * policy file is untrusted, so it is never turned into a regular expression.
 */
export function globMatches(pattern: string, value: string): boolean {
  const atoms = Array.from(pattern, (text) =>
    text === '*'
      ? ({ kind: 'any', acrossLines: true } as const)
      : ({ kind: 'literal', text } as const),
  );
  return wildcardMatcher(atoms, true).test(value);
}
