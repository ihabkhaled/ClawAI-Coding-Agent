/** The most header lines read; a longer header is reported as broken. */
export const SCOPED_RULE_HEADER_LINES = 100;

/** The most patterns one rule may name. */
export const SCOPED_RULE_MAX_PATTERNS = 32;

/** The longest pattern accepted. */
export const SCOPED_RULE_PATTERN_CHARS = 200;

/** The most patterns one rule may become once `{a,b}` groups are written out. */
export const SCOPED_RULE_MAX_EXPANDED = 64;

/**
 * The only header fields that are read. A tool, model, permission, hook or
 * command named in a header is never looked at.
 */
export const SCOPED_RULE_HEADER_KEYS: ReadonlySet<string> = new Set([
  'paths',
  'globs',
  'applyto',
  'trigger',
  'alwaysapply',
]);
