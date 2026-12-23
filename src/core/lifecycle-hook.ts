import { z } from 'zod';

import { globMatches } from './glob-match';
import { NEW_HOOK_EVENTS, RUN_HOOK_EVENTS } from './lifecycle-hook-events.constants';

import type { LifecycleHook } from './lifecycle-hook.types';

/** The moments a hook can run at. */
export const HOOK_EVENTS = [...RUN_HOOK_EVENTS, ...NEW_HOOK_EVENTS] as const;

/** How long a hook may take before it is killed; a blocking guard that is killed refuses. */
export const HOOK_TIMEOUT_MS = 10_000;

export const lifecycleHookSchema = z
  .object({
    event: z.enum(HOOK_EVENTS),
    command: z.string().min(1).max(4_096),
    arguments: z.array(z.string().max(4_096)).max(64).default([]),
    /**
     * Which tools the hook applies to, as a `*` glob against the tool name.
     * Absent means every tool, which is the honest default for a hook the user
     * wrote deliberately.
     */
    toolGlob: z.string().min(1).max(200).optional(),
    /** Whether failing, hanging or crashing blocks. Only on `BLOCKABLE_HOOK_EVENTS`. */
    blocking: z.boolean().default(false),
  })
  .strict();

export const MAX_LIFECYCLE_HOOKS = 50;

/**
 * The user's hooks, entry by entry: one typing mistake must not switch off the
 * blocking guards written beside it. `rejected` is what the user is warned about.
 */
export function readLifecycleHooks(value: unknown): {
  readonly hooks: readonly LifecycleHook[];
  readonly rejected: number;
} {
  if (value === undefined || value === null) return { hooks: [], rejected: 0 };
  if (!Array.isArray(value)) return { hooks: [], rejected: 1 };
  const hooks = value
    .slice(0, MAX_LIFECYCLE_HOOKS)
    .flatMap((entry: unknown) => lifecycleHookSchema.safeParse(entry).data ?? []);
  return { hooks, rejected: value.length - hooks.length };
}

/**
 * The hooks that apply to one event, in the order they were configured.
 *
 * Configuration order is execution order because hooks are a list a person
 * wrote, and reordering someone's list to be clever is how a hook that was
 * meant to run first stops doing its job.
 */
export function hooksForEvent(
  hooks: readonly LifecycleHook[],
  event: LifecycleHook['event'],
  toolName?: string,
): LifecycleHook[] {
  return hooks.filter((hook) => {
    if (hook.event !== event) return false;
    if (hook.toolGlob === undefined) return true;
    return toolName !== undefined && globMatches(hook.toolGlob, toolName);
  });
}
