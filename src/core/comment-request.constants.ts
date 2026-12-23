import type { CommentRequestKind } from './comment-request.types';

export const COMMENT_REQUEST_MARKERS: readonly (readonly [string, CommentRequestKind])[] = [
  ['AI!', 'change'],
  ['AI?', 'ask'],
];

/** Every marker has this length; a shorter typed span cannot hold one. */
export const COMMENT_REQUEST_MARKER_LENGTH = 3;

/** A longer line is generated or minified, not a comment somebody typed. */
export const COMMENT_REQUEST_LINE_LIMIT = 2_000;

/** How much of the file goes with a question. */
export const COMMENT_EXCERPT_LINES_AROUND = 60;
export const COMMENT_EXCERPT_MAX_BYTES = 24_000;

const SLASHES = ['//'];
const HASH = ['#'];
const DASHES = ['--'];

/**
 * The line comment signs of each language. A language that is not listed starts
 * nothing: guessing would take `i-- AI!` or a Markdown heading for a comment.
 */
export const LINE_COMMENT_SIGNS: ReadonlyMap<string, readonly string[]> = new Map<
  string,
  readonly string[]
>([
  ...[
    'c',
    'cpp',
    'csharp',
    'cuda-cpp',
    'dart',
    'fsharp',
    'go',
    'groovy',
    'java',
    'javascript',
    'javascriptreact',
    'jsonc',
    'kotlin',
    'less',
    'objective-c',
    'objective-cpp',
    'prisma',
    'rust',
    'scala',
    'scss',
    'swift',
    'typescript',
    'typescriptreact',
  ].map((id) => [id, SLASHES] as const),
  ...[
    'coffeescript',
    'dockercompose',
    'dockerfile',
    'elixir',
    'graphql',
    'julia',
    'makefile',
    'perl',
    'powershell',
    'python',
    'r',
    'ruby',
    'shellscript',
    'terraform',
    'toml',
    'yaml',
  ].map((id) => [id, HASH] as const),
  ...['haskell', 'lua', 'sql'].map((id) => [id, DASHES] as const),
  ['php', [...SLASHES, ...HASH]],
]);
