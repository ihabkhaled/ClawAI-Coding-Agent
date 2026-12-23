export const DEBUG_TAG_PREFIX = 'CLAW_DEBUG_';
export const DEBUG_TAG_PATTERN = /^CLAW_DEBUG_[0-9a-f]{12}$/u;

/** A longer line is minified or generated, and is never deleted for the user. */
export const PROBE_LINE_LIMIT = 2_000;

/** How much marked output one prompt carries: the last lines, each cut to a length. */
export const EVIDENCE_LINE_COUNT = 200;
export const EVIDENCE_LINE_LENGTH = 500;

/** The start of a statement that only logs, up to and including its opening bracket. */
export const LOG_CALL_START =
  /^(?:(?:console|logger|log|Log|logging|tracing|fmt|this\.logger|self\.logger|System\.out|System\.err|Console|Debug|process\.stdout|process\.stderr|sys\.stdout|sys\.stderr)(?:\.|::)[A-Za-z]+!?|print|println!?|eprintln!?|printf|puts|error_log|var_dump|NSLog)\(/u;

/** A log command without brackets: shell, PowerShell, Ruby and PHP. */
export const LOG_WORD_START = /^(?:echo|printf|puts|Write-Host|Write-Output)\s+\S/u;

/** C++ stream output, one statement. */
export const LOG_STREAM = /^(?:std::)?c(?:out|err)\s*<<[^;]*;$/u;

/** Calls inside a log statement that change nothing. Any other call may be the user's own work. */
export const HARMLESS_CALLS: ReadonlySet<string> = new Set([
  'JSON.stringify',
  'String',
  'len',
  'repr',
  'str',
  'type',
  'typeof',
]);

/** A line above that owns the next statement without brackets around it. */
export const BARE_CONTROL_HEADER = /^(?:\}\s*)?(?:if|else|for|foreach|while|do)\b/u;
export const BARE_CONTROL_END = /(?:\)|\belse|\bdo)$/u;

/** A line above that is not finished, so the next line belongs to it. */
export const UNFINISHED_LINE = /(?:=>|[,([=+&|?.\\]|\breturn)$/u;

/** A line above that opens a block by indentation or by a word. */
export const BLOCK_OPENER = /(?::|\b(?:then|do))$/u;
