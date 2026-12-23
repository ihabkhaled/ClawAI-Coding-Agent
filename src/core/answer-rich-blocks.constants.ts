/** The fenced-code language tag that marks a Mermaid diagram, e.g. ` ```mermaid `. */
export const MERMAID_FENCE_LANGUAGE = 'mermaid';

/** The delimiter that opens and closes a block math expression, e.g. `$$ x^2 $$`. */
export const MATH_BLOCK_DELIMITER = '$$';

/**
 * A rich block longer than this is left as plain text instead of being parsed out: it protects the
 * offline renderer from a pathological answer, and keeps one malformed block from hiding the rest of
 * the answer. Chosen well above any diagram or formula a model would plausibly write.
 */
export const ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH = 20_000;

/** An inline formula, `\( ... \)`, is looked for this far and no further. */
export const ANSWER_INLINE_MATH_MAX_LENGTH = 500;
