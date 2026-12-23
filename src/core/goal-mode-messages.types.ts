/** Host to panel: show the goal form. */
export interface GoalModeOpenMessage {
  readonly type: 'goalModeOpen';
}

/** One check in a `goalModeStatus` update, as the panel renders it. */
export interface GoalModeStatusCheck {
  readonly id: string;
  readonly text: string;
  readonly state: 'met' | 'open' | 'waived';
}

/**
 * Host to panel: the goal, its checks and where it stands. The budget and the
 * state arrive as finished, translated strings: the host, never the panel,
 * turns a raw amount into one (see F108 and `src/services/goal-mode-wording.ts`).
 */
export interface GoalModeStatusMessage {
  readonly type: 'goalModeStatus';
  readonly runId: string;
  readonly statement: string;
  readonly checks: readonly GoalModeStatusCheck[];
  readonly usageText: string;
  readonly stateText: string;
  /** `waiting` needs the user's answer; every `stop-` value is an end. */
  readonly outcome:
    'continue' | 'stop-budget' | 'stop-ended' | 'stop-met' | 'stop-stopped' | 'waiting';
}

/** Host to panel: the goal, checks or limits the user submitted were refused. */
export interface GoalModeRefusedMessage {
  readonly type: 'goalModeRefused';
  readonly refusal: string;
}
