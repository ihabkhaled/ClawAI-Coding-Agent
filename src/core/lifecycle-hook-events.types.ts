import type { NEW_HOOK_EVENTS } from './lifecycle-hook-events.constants';

/** One of the moments added beyond the original four hook events. */
export type NewHookEvent = (typeof NEW_HOOK_EVENTS)[number];

/**
 * A run is waiting on the user (or a plugin's approval flow) before `toolName`
 * runs. No prompt or tool-argument text travels on this payload: the agent's
 * "never log a prompt" rule applies to a hook's environment exactly as it
 * does to a log line, and a hook command is an external process the same way
 * a log sink is.
 */
export interface ApprovalRequestedHookPayload {
  readonly event: 'approval-requested';
  readonly toolName: string;
  readonly requestId: string;
}

/**
 * A run stopped before finishing. By the time a hook could run, the stop has
 * already happened — there is nothing left for a hook to prevent, which is
 * why `interrupt` cannot block (see `./lifecycle-hook-block.ts`).
 */
export interface InterruptHookPayload {
  readonly event: 'interrupt';
  readonly reason: 'user' | 'budget' | 'error';
}

/**
 * A conversation is about to be compacted, carrying only its size. Blocking
 * compaction risks the run crashing against its context window instead, a
 * worse outcome than the compaction a hook disliked, so this event is
 * advisory only.
 */
export interface BeforeCompactionHookPayload {
  readonly event: 'before-compaction';
  readonly messageCount: number;
}

/**
 * A sub-agent is about to start. No task text travels on this payload, for
 * the same reason `ApprovalRequestedHookPayload` carries no prompt text.
 */
export interface SubAgentStartHookPayload {
  readonly event: 'sub-agent-start';
  readonly subAgentId: string;
}

/** How a sub-agent finished. */
export interface SubAgentEndHookPayload {
  readonly event: 'sub-agent-end';
  readonly subAgentId: string;
  readonly outcome: 'completed' | 'failed' | 'cancelled';
}

/** The payload carried by one of the new hook events, keyed by `event`. */
export type NewHookEventPayload =
  | ApprovalRequestedHookPayload
  | InterruptHookPayload
  | BeforeCompactionHookPayload
  | SubAgentStartHookPayload
  | SubAgentEndHookPayload;
