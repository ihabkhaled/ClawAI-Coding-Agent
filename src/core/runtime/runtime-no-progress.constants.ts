import { REPEAT_BLOCK_AT, REPEAT_STUCK_AT, REPEAT_WINDOW } from '../repetition-guard.constants';

/*
 * Every threshold is looser than the identical-call guard's (refuse at 3,
 * escalate at 5, stop at 8). One shared failure across different calls is a
 * weaker signal than one identical call: each may be an honest new attempt. So
 * this check never withholds a call, speaks later, and stops at double the count.
 * They are derived from that guard so they cannot drift below it.
 */

/** The failure with one cause at which the model is told to change strategy. */
export const NO_PROGRESS_NUDGE_AT = REPEAT_BLOCK_AT + 1;

/** The failure at which the note tells the model to drop the approach. */
export const NO_PROGRESS_ESCALATE_AT = REPEAT_STUCK_AT;

/** The failure at which the run ends as stuck. */
export const NO_PROGRESS_STUCK_AT = REPEAT_STUCK_AT * 2;

/** How many recent calls one cause is counted across. */
export const NO_PROGRESS_WINDOW = REPEAT_WINDOW;

/**
 * Failures a run may take after being told to change strategy, over the whole
 * run: two full streaks from the first note to the brink of stuck. Progress
 * resets a streak but never refills this, so "fail, change something small,
 * fail again" cannot go on for ever.
 */
export const NO_PROGRESS_RECOVERY_BUDGET = (NO_PROGRESS_STUCK_AT - NO_PROGRESS_NUDGE_AT) * 2;

/** The code under which the dispatcher reports whatever an executor threw. */
export const EXECUTOR_FAILURE_CODE = 'TOOL_EXECUTION_FAILED';

/**
 * An executor's refusal or cancellation: a person's, a policy's or the operating
 * system's answer. Never counted, so the agent is never told to find another
 * way round it. A refused network connection is not one.
 */
export const REFUSAL_MESSAGE_PATTERN =
  /\b(?:not (?:been )?approved|denied|declined|dismissed|cancell?ed|not permitted|permissions?|EACCES|EPERM|trusted workspace|workspace trust|not trusted|operation was aborted|rejected by (?:the )?user|user rejected)\b/iu;

/** How much of a normalised message identifies a cause. */
export const FINGERPRINT_MESSAGE_CHARACTERS = 500;

/**
 * The parts of a message that differ between two runs of one failure, in the
 * order they are replaced. Paths, file names and short numbers such as exit
 * codes are kept: they tell two failures apart.
 */
export const FINGERPRINT_REPLACEMENTS: readonly (readonly [RegExp, string])[] = [
  // ISO dates and timestamps, then a clock time on its own.
  [
    /\d{4}-\d{2}-\d{2}(?:[t ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:z|[+-]\d{2}:?\d{2})?)?/giu,
    '<time>',
  ],
  [/\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\b/gu, '<time>'],
  [/\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/giu, '<id>'],
  // The first folder under a temporary directory is made up for each run; the
  // last form is the macOS per-user one. A source folder named `t` is not one.
  [
    /((?:[\\/](?:tmp|temp)|\/var\/folders\/[^/\s]+\/[^/\s]+\/T)[\\/]+)[^\\/\s'"`:]+(?=[\\/])/giu,
    '$1<random>',
  ],
  // A ULID, bare or behind a prefix such as run_ or inv_.
  [/(?<![\da-z])[0-7][\da-hjkmnp-tv-z]{25}(?![\da-z])/giu, '<id>'],
  // Digests, short git hashes and long numbers such as epoch times.
  [/(?<![\da-z])(?=[a-f]*\d)[\da-f]{7,}(?![\da-z])/giu, '<id>'],
  [
    /(?<![\da-z.])\d+(?:\.\d+)?\s?(?:ms|milliseconds?|s|secs?|seconds?)(?![\da-z])/giu,
    '<duration>',
  ],
  [/\bpid[\s:=#]*\d+/giu, 'pid <id>'],
];

/** A word long enough to be a made-up name, such as 8f3k2a or aB3dEf. */
export const MADE_UP_WORD_PATTERN = /(?<![\da-z])[\da-z]{6,}(?![\da-z])/giu;

/** Where a word changes between letters and digits. */
export const LETTER_DIGIT_SWITCH_PATTERN = /(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/giu;

/** A made-up word switches at least this often; page1 and sha256 switch once. */
export const MADE_UP_WORD_SWITCHES = 2;

/** The note on a failure whose cause keeps coming back. */
export function changeStrategyNote(times: number): string {
  return `This is failure ${String(times)} with the same cause from this tool, and no change has succeeded in between. Another variation of the same call is unlikely to help. Change strategy: read the error again, check the assumption behind the call, then use a different approach or tool.`;
}

/** The note once the same cause keeps coming back anyway. */
export function dropApproachNote(times: number): string {
  return `This same failure has now happened ${String(times)} times with no successful change. STOP retrying this approach. Take a different route now, or finish with your report and say what is blocking you.`;
}
