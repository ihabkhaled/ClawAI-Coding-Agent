import type { NewHookEvent } from './lifecycle-hook-events.types';
import type { HookDecision } from './lifecycle-hook.types';

/**
 * The new events a hook can still refuse before they take effect.
 *
 * `interrupt` has already happened by the time a hook could run — the user
 * (or the budget, or an error) already decided to stop, and there is nothing
 * left to prevent, the same reasoning `./lifecycle-hook.ts` applies to
 * `after-tool`. `before-compaction` keeps a run inside its context window;
 * refusing it risks the run crashing instead, a worse outcome than the
 * compaction a hook disliked, so it stays advisory. `sub-agent-end` is after
 * the fact for the same reason `after-tool` is: the sub-agent already ran.
 *
 * `approval-requested` and `sub-agent-start` are each a decision that has not
 * happened yet, so a hook can still stand in front of it.
 */
export const BLOCKABLE_NEW_HOOK_EVENTS = ['approval-requested', 'sub-agent-start'] as const;

function isBlockable(event: NewHookEvent): boolean {
  return (BLOCKABLE_NEW_HOOK_EVENTS as readonly NewHookEvent[]).includes(event);
}

/**
 * What a finished hook means for one of the new events.
 *
 * A hook can only ever block; nothing here can turn a call that policy
 * already denied into one that runs — there is no "allowed" outcome to grant,
 * only the absence of a block. A hook that was not configured to block, or
 * that watches an event with nothing left to prevent, can only ever report
 * `passed` or `advisory-failure`, never `blocked`, however it exits.
 *
 * A timeout is explicitly not a block, for the same reason
 * `./lifecycle-hook.ts`'s `decideFromHook` treats one that way: a hook that
 * hung said nothing, and treating silence as refusal would let a wedged
 * script halt every run on the machine.
 */
export function decideFromNewHook(
  event: NewHookEvent,
  blocking: boolean,
  exitCode: number | undefined,
  timedOut: boolean,
): HookDecision {
  if (timedOut) return { blocked: false, reason: 'timed-out' };
  if (!blocking || !isBlockable(event)) {
    return { blocked: false, reason: exitCode === 0 ? 'passed' : 'advisory-failure' };
  }
  return exitCode === 0
    ? { blocked: false, reason: 'passed' }
    : { blocked: true, reason: 'refused' };
}
