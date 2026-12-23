export const COMMIT_DATA_OPEN = '<untrusted-commit-data>';
export const COMMIT_DATA_CLOSE = '</untrusted-commit-data>';

/**
 * The diff's share of the question, counted after JSON escaping. With the other
 * parts at their worst it stays under the model helper's 100,000 characters.
 */
export const COMMIT_DIFF_BUDGET = 60_000;
/** More files than this and each would get too little to say anything. */
export const COMMIT_MAX_FILES_SHOWN = 150;

export const COMMIT_MAX_SUBJECTS = 20;
export const COMMIT_MAX_SUBJECT_CHARACTERS = 100;
export const COMMIT_MAX_RULES_CHARACTERS = 3_000;
export const COMMIT_MAX_HINT_CHARACTERS = 1_000;

export const COMMIT_MAX_ANSWER_SUBJECT = 300;
export const COMMIT_MAX_ANSWER_BODY = 4_000;

export const COMMIT_CUT_NOTE = '[the rest of this file was not included]\n';
export const COMMIT_NAME_ONLY_NOTE = '[new file, its content was not read]';
/** The line the output buffer writes where it dropped the middle of a long output. */
export const COMMIT_OUTPUT_GAP = /\n… \d+ bytes omitted;/u;

/** Trailers that speak for a person. The model has no authority to add one. */
export const COMMIT_IDENTITY_TRAILER =
  /^(?:co-authored-by|signed-off-by|reviewed-by|acked-by|approved-by|tested-by)\s*:/iu;

/** Where commitlint keeps its configuration, in the order it is looked for. */
export const COMMITLINT_FILES: readonly string[] = [
  '.commitlintrc',
  '.commitlintrc.json',
  '.commitlintrc.yaml',
  '.commitlintrc.yml',
  '.commitlintrc.js',
  '.commitlintrc.cjs',
  '.commitlintrc.mjs',
  '.commitlintrc.ts',
  '.commitlintrc.cts',
  '.commitlintrc.mts',
  'commitlint.config.js',
  'commitlint.config.cjs',
  'commitlint.config.mjs',
  'commitlint.config.ts',
  'commitlint.config.cts',
  'commitlint.config.mts',
];
export const COMMITLINT_PACKAGE_FILE = 'package.json';
