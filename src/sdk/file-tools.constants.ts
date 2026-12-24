import { HEADLESS_MAX_CONTENT_BYTES } from '../headless/headless-session.constants';

/**
 * The most characters `read` returns when asked for the most, always cut at a
 * line boundary. Reached only through the optional `maxChars` argument.
 */
export const FILE_READ_MAX_CHARS = 48_000; // invariant(context-protection): one read never exceeds this, whatever else is raised

/**
 * The characters `read` returns when `maxChars` is not given. Tool results are
 * billed cumulatively against the run's result budget, so the default slice is
 * small and the model follows `nextLine` when it needs more.
 */
export const FILE_READ_DEFAULT_CHARS = 8_000;

/** The smallest `maxChars` a read accepts. */
export const FILE_READ_MIN_CHARS = 500;

/** Files larger than this are refused by `read`; the model is told to use ranges or search. */
export const FILE_READ_MAX_BYTES = 5 * 1024 * 1024;

/** Files larger than this cannot be edited by `update`. */
export const FILE_UPDATE_MAX_BYTES = 5 * 1024 * 1024;

/** The most pairs one `update` call's `edits` array may hold. */
export const FILE_UPDATE_MAX_EDITS = 20;

/** The most entries `list` returns unless `toolLimits.listMaxEntries` says otherwise. */
export const FILE_LIST_MAX_ENTRIES = 400;

/** The deepest `list` recurses, whatever is asked. */
export const FILE_LIST_MAX_DEPTH = 4;

/** The depth `list` uses when `recursive` is true and no depth is given. */
export const FILE_LIST_DEFAULT_RECURSIVE_DEPTH = 3;

/** The most paths `glob` returns. */
export const FILE_GLOB_MAX_RESULTS = 500;

/** The most matches `search` returns. */
export const FILE_SEARCH_MAX_MATCHES = 100;

/** Matching lines are cut to this many characters. */
export const FILE_SEARCH_LINE_CHARS = 200;

/** Files larger than this are skipped by `search`. */
export const FILE_SEARCH_MAX_FILE_BYTES = 1024 * 1024;

/** Lines are truncated to this before a regular expression sees them. */
export const FILE_SEARCH_REGEX_LINE_CHARS = 4_000;

/** A `multiline: true` match (and the file it is tested against) is cut to this many characters. */
export const FILE_SEARCH_MULTILINE_FILE_CHARS = 200_000;

/** The excerpt shown for one `multiline: true` match. */
export const FILE_SEARCH_MULTILINE_EXCERPT_CHARS = 1_000;

/** The longest regular expression or glob accepted. */
export const FILE_PATTERN_MAX_CHARS = 300;

/** Most wildcards (`*`, `?`, `{`) a glob may hold; each one multiplies the matching work. */
export const FILE_GLOB_MAX_WILDCARDS = 8;

/** Most quantifiers (`*`, `+`, `?`, `{n,m}`) a search regex may hold. */
export const FILE_REGEX_MAX_QUANTIFIERS = 8;

/** Longest stretch of synchronous matching before a search yields to the event loop. */
export const FILE_SLICE_MS = 15;

/** How long a walk (search or glob) may run before it returns what it has. */
export const FILE_WALK_BUDGET_MS = 8_000;

/**
 * The most directory entries one walk visits, so a huge tree cannot run away.
 * invariant(process-protection): bounds memory and time whatever the user's limits say.
 */
export const FILE_WALK_MAX_ENTRIES = 100_000;

/** How much of the start of a file is inspected to decide it is binary. */
export const FILE_BINARY_SNIFF_BYTES = 8_000;

/** Directories that hold generated or vendored content; skipped by list, glob and search. */
export const FILE_IGNORED_DIRECTORIES: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  '.next',
]);

/**
 * The ceiling on the serialized size of any tool result.
 * invariant(context-protection): no limit a user raises may flood the model's context.
 */
export const TOOL_RESULT_MAX_CHARS = 60_000;

/** Appended to a string field that was cut by the result guard. */
export const TOOL_RESULT_CUT_MARKER = '...[truncated]';

/** The smallest per-string cap the result guard will try before giving up on fields. */
export const TOOL_RESULT_MIN_FIELD_CHARS = 200;

// Bounds are checked by the tool on arrival (file-tools-*.ts), so the model is not sent them.
const LINE_NUMBER = { type: 'integer' } as const;
const PATTERN_TEXT = { type: 'string' } as const;

/** Category of each `workspace.file` operation. */
export const FILE_TOOL_OPERATIONS = {
  read: 'read',
  list: 'read',
  glob: 'read',
  search: 'read',
  stat: 'read',
  create: 'write',
  update: 'write',
  delete: 'write',
  rename: 'write',
} as const;

/** What the model is told about `workspace.file`; it is the only documentation it gets. */
export const FILE_TOOL_DESCRIPTION = [
  'Workspace files; paths relative to its root.',
  'read {path, startLine?, endLine?} or {path, offset?, limit?}, maxChars? (default 8000, max 48000): line-cut, continues at nextLine. PDF/Office as text; binary refused.',
  'list {path?, recursive?, depth?}: {type,size} entries; skips git/build dirs; max 400.',
  'glob {pattern, path?}: matches e.g. **/*.ts (no / = any depth); max 500.',
  'search {query|regex, path?, include?, exclude?, caseSensitive?, multiline?}: {path,line,text}; max 100; skips binary, files >1MB; ' +
    'exclude mirrors include; multiline spans lines.',
  'stat {path}. create {path, content}: overwrites, makes folders.',
  'update {path, oldText, newText, expectedCount?, replaceAll?} or {path, edits:[{oldText,newText,expectedCount?,replaceAll?}]}: exact replace(s); ' +
    'each fails unless its oldText matches expectedCount times (default 1) — add context. Multi-edit is atomic: none write if any fails.',
  'delete {path}. rename {path, to}: fails if the target exists.',
].join('\n');

/** The JSON schema for every `workspace.file` argument; each is used by the operations named above. */
export const FILE_TOOL_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    path: { type: 'string' },
    to: { type: 'string' },
    content: { type: 'string', maxLength: HEADLESS_MAX_CONTENT_BYTES },
    startLine: LINE_NUMBER,
    endLine: LINE_NUMBER,
    offset: LINE_NUMBER,
    limit: LINE_NUMBER,
    maxChars: LINE_NUMBER,
    recursive: { type: 'boolean' },
    depth: LINE_NUMBER,
    pattern: PATTERN_TEXT,
    query: PATTERN_TEXT,
    regex: PATTERN_TEXT,
    include: PATTERN_TEXT,
    exclude: PATTERN_TEXT,
    multiline: { type: 'boolean' },
    caseSensitive: { type: 'boolean' },
    oldText: { type: 'string', maxLength: HEADLESS_MAX_CONTENT_BYTES },
    newText: { type: 'string', maxLength: HEADLESS_MAX_CONTENT_BYTES },
    expectedCount: LINE_NUMBER,
    replaceAll: { type: 'boolean' },
    // edits[] items skip additionalProperties: false to stay inside the catalog's
    // character budget; maxLength stays, it is the only cap on a pasted edit's size.
    edits: {
      type: 'array',
      maxItems: FILE_UPDATE_MAX_EDITS,
      items: {
        type: 'object',
        properties: {
          oldText: { type: 'string', maxLength: HEADLESS_MAX_CONTENT_BYTES },
          newText: { type: 'string', maxLength: HEADLESS_MAX_CONTENT_BYTES },
          expectedCount: LINE_NUMBER,
          replaceAll: { type: 'boolean' },
        },
      },
    },
  },
} as const;
