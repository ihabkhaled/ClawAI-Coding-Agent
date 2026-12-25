import type { AgentPermissions } from './workspace-toolkit.types';

/** Whether a conversation holds text from outside; shared by an agent and every sub-agent it starts. */
export interface OutsideTextMark {
  readonly holds: () => boolean;
  readonly mark: () => void;
  /** Holds until released, without telling anyone: for a history that could not be read. */
  readonly hold: () => () => void;
  /** Counts a change refused because nobody could approve it. */
  readonly refuse: () => void;
  readonly refusals: () => number;
}

/** What decides a change once outside text is in the conversation. */
export interface OutsideTextGuard {
  readonly mark: OutsideTextMark;
  readonly approve: AgentPermissions['approve'];
  readonly asked: Set<string>;
}
