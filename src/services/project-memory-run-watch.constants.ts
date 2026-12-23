/**
 * The only tool calls a run may make and still suggest a note: they read or
 * change this workspace, or talk to the user. Everything else, including any
 * tool added later, counts as outside content.
 */
export const LOCAL_TOOL_OPERATIONS: Readonly<Record<string, readonly string[] | 'every'>> = {
  'knowledge.context': 'every',
  'runtime.ask': 'every',
  'runtime.end': 'every',
  'runtime.goal': 'every',
  'workspace.files': 'every',
  'workspace.intelligence': 'every',
  'workspace.planning': 'every',
  'workspace.quality': ['discover', 'plan', 'run'],
  'workspace.git': [
    'status',
    'diff',
    'branches',
    'worktrees',
    'conflicts',
    'create-branch',
    'stage',
    'unstage',
    'commit',
  ],
};

/** A longer prompt is likely to hold pasted or generated material. */
export const OWN_PROMPT_MAX_CHARS = 4_000;

/** Signs that a prompt carries outside content: a link, a pull request, or a quoted block. */
export const OUTSIDE_PROMPT_PATTERN = /https?:\/\/|\buntrusted\b|\b(?:pull|merge) request\b/iu;

/** Only the end of an answer is kept: the suggestion is its last line. */
export const ANSWER_TAIL_CHARS = 4_000;
