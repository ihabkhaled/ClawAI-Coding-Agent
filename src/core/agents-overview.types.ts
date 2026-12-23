import type { SessionActivity } from './chat-session-status.types';
import type { SubAgentTaskStatus } from './multi-agent-dag';

/** The four kinds of running work the agent can have open at once. */
export type AgentOverviewKind = 'chat' | 'sub-agent' | 'background-process' | 'scheduled-run';

/** What a background process is doing, mirrored from `SupervisedProcessSnapshot['lifecycle']`. */
export type BackgroundProcessLifecycle = 'running' | 'paused' | 'exited' | 'disposed';

/** What a chat request is doing, or what it is asking the user. */
export type AgentOverviewChatActivity = SessionActivity | 'awaiting-answer' | 'queued';

/** Whether a scheduled task still has runs ahead of it. */
export type ScheduledRunState = 'scheduled' | 'exhausted';

/** One row's state, typed by its kind so a chat cannot report a process lifecycle. */
export type AgentOverviewState =
  AgentOverviewChatActivity | SubAgentTaskStatus | BackgroundProcessLifecycle | ScheduledRunState;

/** What can be done to a row from the list, per acceptance criterion 2. */
export type AgentOverviewAction = 'stop' | 'open' | 'approve';

export interface AgentOverviewChatInput {
  readonly sessionId: string;
  readonly subject: string;
  readonly activity: AgentOverviewChatActivity;
  /** Whether Stop would act on exactly this entry; a waiting question names no run. */
  readonly stoppable: boolean;
  readonly updatedAt: number;
}

export interface AgentOverviewSubAgentInput {
  readonly taskId: string;
  readonly goal: string;
  readonly status: SubAgentTaskStatus;
  /** Tokens of the attempts that ended; undefined before the first one does. */
  readonly tokens: number | undefined;
}

export interface AgentOverviewBackgroundProcessInput {
  readonly sessionId: string;
  readonly title: string;
  readonly lifecycle: BackgroundProcessLifecycle;
  readonly startedAt: number;
}

export interface AgentOverviewScheduledRunInput {
  readonly id: string;
  readonly label: string;
  readonly nextRunAt: number;
  readonly runs: number;
  readonly maxRuns: number;
}

/**
 * Everything the aggregator needs. Each list comes from its own source
 * (`ChatSessionDescriptor`, the sub-agent coordinator, the process
 * supervisor, `ScheduledTask`); nothing here reaches into `vscode` or any of
 * them directly, so the mapping stays testable without a running extension.
 */
export interface AgentOverviewInput {
  readonly chats: readonly AgentOverviewChatInput[];
  readonly subAgents: readonly AgentOverviewSubAgentInput[];
  readonly backgroundProcesses: readonly AgentOverviewBackgroundProcessInput[];
  readonly scheduledRuns: readonly AgentOverviewScheduledRunInput[];
}

export interface AgentOverviewRow {
  /** `${kind}:${the source's own id}` — unique across every list. */
  readonly id: string;
  readonly kind: AgentOverviewKind;
  readonly title: string;
  readonly state: AgentOverviewState;
  /**
   * Weighted tokens spent, when the source tracks them. Chats, background
   * processes and scheduled runs do not carry a per-row figure yet — see
   * `docs/plans/2026-12-05-feature-backlog.md` item 11's open questions —
   * so this stays `undefined` for them rather than a guessed number.
   */
  readonly costTokens: number | undefined;
  /** True only when the row cannot move again without the user. */
  readonly waitingOnUser: boolean;
  readonly actions: readonly AgentOverviewAction[];
  readonly updatedAt: number;
}
