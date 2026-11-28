import { repetitionTarget } from '../repetition-guard';

import {
  EXECUTOR_FAILURE_CODE,
  FINGERPRINT_MESSAGE_CHARACTERS,
  FINGERPRINT_REPLACEMENTS,
  LETTER_DIGIT_SWITCH_PATTERN,
  MADE_UP_WORD_PATTERN,
  MADE_UP_WORD_SWITCHES,
  NO_PROGRESS_ESCALATE_AT,
  NO_PROGRESS_NUDGE_AT,
  NO_PROGRESS_RECOVERY_BUDGET,
  NO_PROGRESS_STUCK_AT,
  NO_PROGRESS_WINDOW,
  REFUSAL_MESSAGE_PATTERN,
  changeStrategyNote,
  dropApproachNote,
} from './runtime-no-progress.constants';

import type { RepetitionCall } from '../repetition-guard.types';
import type {
  RuntimeFailure,
  RuntimeNoProgressOptions,
  RuntimeNoProgressState,
  RuntimeNoProgressWatch,
} from './runtime-no-progress.types';

function withoutMadeUpWord(word: string): string {
  const switches = word.split(LETTER_DIGIT_SWITCH_PATTERN).length - 1;
  return switches >= MADE_UP_WORD_SWITCHES ? '<id>' : word;
}

/** A failure message without the ids, times and random names that change between runs. */
export function normalizeFailureMessage(message: string): string {
  return FINGERPRINT_REPLACEMENTS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    message,
  )
    .replace(MADE_UP_WORD_PATTERN, withoutMadeUpWord)
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase()
    .slice(0, FINGERPRINT_MESSAGE_CHARACTERS);
}

/** One cause: the tool, the error code and the normalised message. Arguments are left out. */
export function failureFingerprint(toolName: string, failure: RuntimeFailure): string {
  return `${toolName}|${failure.code}|${normalizeFailureMessage(failure.message)}`;
}

/** Whether the text is a refusal or a cancellation rather than something that went wrong. */
export function isRefusalMessage(message: string): boolean {
  return REFUSAL_MESSAGE_PATTERN.test(message);
}

/**
 * Refusals arrive as text only through a thrown executor error. The other
 * failure codes are the runtime's own, and their text may quote a field name.
 */
function isRefusal(failure: RuntimeFailure): boolean {
  return failure.code === EXECUTOR_FAILURE_CODE && isRefusalMessage(failure.message);
}

function remember(state: RuntimeNoProgressState, fingerprint: string | undefined): void {
  state.recent.push(fingerprint);
  if (state.recent.length > NO_PROGRESS_WINDOW) state.recent.shift();
}

/** Takes one failure from the budget and ends the run when it or the streak is used up. */
function spend(
  state: RuntimeNoProgressState,
  call: RepetitionCall,
  times: number,
  options: RuntimeNoProgressOptions,
): void {
  state.spent += 1;
  const exhausted = times >= NO_PROGRESS_STUCK_AT || state.spent > NO_PROGRESS_RECOVERY_BUDGET;
  if (!exhausted || state.stuck) return;
  state.stuck = true;
  options.onStuck({
    tool: call.toolName,
    operation: call.operation,
    times,
    target: repetitionTarget(call),
  });
}

/**
 * Catches a run that fails the same way through different calls, which the
 * identical-call guard cannot see. First the model is told to change strategy;
 * much later, or once the run's recovery budget is spent, the run is stuck.
 *
 * Pure: the caller runs each call and reports how it ended. A denial, a
 * cancellation and a timeout are not reported, and a refusal that arrives as
 * an executor error is ignored here.
 */
export function createRuntimeNoProgressWatch(
  options: RuntimeNoProgressOptions,
): RuntimeNoProgressWatch {
  const state: RuntimeNoProgressState = { recent: [], spent: 0, stuck: false };
  return {
    succeeded: (kind) => {
      if (kind === 'change') state.recent.length = 0;
      else remember(state, undefined);
    },
    failed: (call, failure, mayStop) => {
      if (isRefusal(failure)) return undefined;
      const fingerprint = failureFingerprint(call.toolName, failure);
      remember(state, fingerprint);
      const times = state.recent.filter((entry) => entry === fingerprint).length;
      if (times < NO_PROGRESS_NUDGE_AT) return undefined;
      if (mayStop) spend(state, call, times, options);
      return times >= NO_PROGRESS_ESCALATE_AT ? dropApproachNote(times) : changeStrategyNote(times);
    },
  };
}
