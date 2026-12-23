import type { HookDecision, HookEvent, LifecycleHook } from './lifecycle-hook.types';

/**
 * The events a hook can still refuse, because what they announce has not
 * happened yet.
 *
 * `interrupt`, `model-switch`, `sub-agent-end`, `after-tool` and `run-end` are
 * after the fact: there is nothing left to prevent. `before-compaction` keeps a
 * conversation inside its context window; refusing it risks the run crashing
 * instead, so it stays advisory.
 */
export const BLOCKABLE_HOOK_EVENTS: readonly HookEvent[] = [
  'before-tool',
  'approval-requested',
  'sub-agent-start',
];

/**
 * What a finished hook means for the moment it was watching.
 *
 * A hook can only ever block; there is no "allowed" outcome to grant, only the
 * absence of a block. Only a hook that asked to be blocking can, and only on an
 * event that has not happened yet.
 *
 * A blocking hook that hung or never produced an exit code blocks too: it is a
 * guard, and a guard that could be passed by making it crash is not one. The
 * same failure from any other hook is advisory.
 */
export function decideFromHook(
  hook: Pick<LifecycleHook, 'blocking' | 'event'>,
  exitCode: number | undefined,
  timedOut: boolean,
): HookDecision {
  const mayBlock = hook.blocking && BLOCKABLE_HOOK_EVENTS.includes(hook.event);
  if (timedOut) return { blocked: mayBlock, reason: 'timed-out' };
  if (exitCode === 0) return { blocked: false, reason: 'passed' };
  if (!mayBlock) return { blocked: false, reason: 'advisory-failure' };
  return { blocked: true, reason: exitCode === undefined ? 'crashed' : 'refused' };
}
