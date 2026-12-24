import type { NEW_HOOK_EVENTS, RUN_HOOK_EVENTS } from './lifecycle-hook-events.constants';

/** One of the original moments: the run and the tool call. */
export type RunHookEvent = (typeof RUN_HOOK_EVENTS)[number];

/** One of the moments added beyond the original four hook events. */
export type NewHookEvent = (typeof NEW_HOOK_EVENTS)[number];

/**
 * A tool call is waiting for the user's approval.
 *
 * No prompt, path, command or argument text travels on this payload: the
 * agent's "never log a prompt" rule applies to what a hook is told exactly as
 * it does to a log line.
 */
export interface ApprovalRequestedHookPayload {
  readonly event: 'approval-requested';
  readonly toolName: string;
  readonly effect: string;
  readonly risk: string;
}

/** Why a run stopped before finishing. `user` covers every cancel, sign-out and folder change included. */
export type InterruptReason = 'blocked' | 'budget' | 'error' | 'user';

/** A run stopped before finishing. It has already happened, so it cannot be blocked. */
export interface InterruptHookPayload {
  readonly event: 'interrupt';
  readonly reason: InterruptReason;
}

/** A conversation is about to be summarized, with its size when the history knows it. */
export interface BeforeCompactionHookPayload {
  readonly event: 'before-compaction';
  readonly messageCount?: number;
}

/** One attempt of a sub-agent is about to start. Its task text is never included. */
export interface SubAgentStartHookPayload {
  readonly event: 'sub-agent-start';
  readonly subAgentId: string;
}

/** How one attempt of a sub-agent finished. */
export interface SubAgentEndHookPayload {
  readonly event: 'sub-agent-end';
  readonly subAgentId: string;
  readonly outcome: 'blocked' | 'cancelled' | 'failed' | 'succeeded';
}

/** The model changed: the user picked another, or a fallback replaced one that was limited. */
export interface ModelSwitchHookPayload {
  readonly event: 'model-switch';
  readonly from: string;
  readonly to: string;
  readonly reason: 'credit' | 'plan' | 'provider-paused' | 'rate-limit' | 'user';
}

/** The payload carried by one of the new hook events, keyed by `event`. */
export type NewHookEventPayload =
  | ApprovalRequestedHookPayload
  | BeforeCompactionHookPayload
  | InterruptHookPayload
  | ModelSwitchHookPayload
  | SubAgentEndHookPayload
  | SubAgentStartHookPayload;

/** A run began or ended. Both have already happened, so a hook can only be told, never asked. */
export interface RunBoundaryHookPayload {
  readonly event: 'run-end' | 'run-start';
}

/** Everything that is announced without waiting for an answer. */
export type AnnouncedHookPayload = NewHookEventPayload | RunBoundaryHookPayload;

/** What one of the original events tells a hook. */
export interface RunHookPayload {
  readonly event: RunHookEvent;
  readonly toolName?: string;
}

/** Everything a hook can be told. */
export type HookPayload = NewHookEventPayload | RunHookPayload;
