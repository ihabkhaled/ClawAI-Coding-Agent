/** What the redactor writes in place of a secret. */
export const HIDDEN_MARK = '[REDACTED]';

/**
 * Characters that show nothing, or that reorder what is shown: controls, format
 * and direction marks, lone surrogates, private use, fillers and odd spaces.
 */
export const UNSEEN_CHARACTERS =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u{a0}\u{1680}\u{2000}-\u{200a}\u{202f}\u{205f}\u{2800}]/gu;

/** Padding long enough to push the rest of a line, or of the card, out of sight. */
export const LONG_SPACE_RUN = /[ \t]{40,}/gu;
export const LONG_LINE_RUN = /\n{10,}/gu;

/** Tools whose text is run as code, so a hidden part of it could be the effect. */
export const TOOLS_THAT_RUN_TEXT: ReadonlySet<string> = new Set([
  'code.gates',
  'process.watch',
  'runtime.elevation',
  'runtime.remote',
  'workspace.command',
  'workspace.container',
  'workspace.database',
  'workspace.notebook',
  'workspace.services',
  'workspace.shell',
]);

/** A hidden part holding one of these may run something. */
export const CODE_IN_HIDDEN_TEXT = /[;|&<>`\n\r(){}]|\$[A-Za-z_({]/u;

/** A value that is computed where it stands is code, not a secret, so it is shown. */
export const COMPUTED_VALUE = /[`(){}]|\$[A-Za-z_({]/u;

/** Header names that carry a credential and that the shared redactor does not name. */
export const SECRET_HEADER_NAME = /auth|session|signature|api-?key/iu;

/** Read first, in this order; every other argument follows as the call gave it. */
export const FIRST_ARGUMENTS: readonly string[] = [
  'method',
  'url',
  'host',
  'service',
  'executable',
  'script',
  'statement',
  'arguments',
  'cwdRootKey',
  'cwd',
  'environment',
];

/** Browser operations that act on the page already open. */
export const BROWSER_PAGE_ACTIONS: ReadonlySet<string> = new Set([
  'click',
  'click-at',
  'download',
  'drag',
  'fill',
  'keyboard',
  'select',
  'type-text',
  'upload',
]);

/** How much of the hash the card shows: `sha256:` and 16 characters. */
export const SHOWN_FINGERPRINT_CHARACTERS = 23;

/** The editor stops drawing very long lines, so the review document wraps them. */
export const REVIEW_LINE_CHARACTERS = 160;

export const APPROVAL_NOT_SHOWABLE_MESSAGE =
  'The approval card cannot show all of this call, so it was not run. Make it shorter, or pass secret values in a file or a variable that is already set.';

/** The longest line a card shows before it is cut; the full text stays one click away. */
export const CARD_LINE_CHARACTERS = 600; // invariant(display): a card must stay readable; the full text is offered beside it

/** Most targets one MCP call lists on its card. */
export const MCP_TARGETS_SHOWN = 10; // invariant(display): a card lists a few targets, never a wall

/** Longest single target shown, in code points. */
export const MCP_TARGET_CHARACTERS = 200; // invariant(display): one target must fit one readable line

/** Argument names whose string value names what a call acts on. */
export const MCP_TARGET_KEYS: ReadonlySet<string> = new Set([
  'path',
  'file',
  'filepath',
  'filename',
  'uri',
  'repo',
  'repository',
  'branch',
  'project',
  'database',
]);
