/** The prompt has room for about 28 KB in all, so a schema has to stay small. */
export const OUTPUT_SCHEMA_MAX_BYTES = 8_000;

/** Nesting past this is a mistake, or a `$ref` that points at itself. */
export const OUTPUT_SCHEMA_MAX_DEPTH = 40;

/** Mismatches reported at once; the first few say what is wrong. */
export const OUTPUT_SCHEMA_MAX_PROBLEMS = 5;

/** How many more times the model is asked when its answer does not match. */
export const OUTPUT_SCHEMA_RETRIES = 2;

/** Where a JSON answer may start inside other text: this many places are tried. */
export const OUTPUT_JSON_MAX_STARTS = 200;

export const OUTPUT_SCHEMA_ERROR_CODE = 'OUTPUT_SCHEMA_MISMATCH';

export const OUTPUT_SCHEMA_TYPES: readonly string[] = [
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
];

/** Keywords that only describe; they never refuse an answer. */
export const OUTPUT_SCHEMA_NOTES: readonly string[] = [
  '$schema',
  '$id',
  '$comment',
  '$defs',
  'definitions',
  'title',
  'description',
  'default',
  'examples',
];

/**
 * Keywords that are checked. Anything else is refused before the run, because a
 * rule that is silently skipped would be reported as satisfied. `pattern` is left
 * out on purpose: a slow expression over model text could hang the runner.
 */
export const OUTPUT_SCHEMA_RULES: readonly string[] = [
  '$ref',
  'type',
  'enum',
  'const',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'anyOf',
  'oneOf',
  'allOf',
];
