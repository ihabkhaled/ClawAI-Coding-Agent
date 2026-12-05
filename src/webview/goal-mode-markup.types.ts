/** Host to panel: open the goal-mode form, replacing the ordinary composer. */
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
 * Host to panel: the goal, its checks and its budget, after a start or a
 * turn. The budget already arrives as a display string — the host, never
 * the panel, turns a raw amount into one (see F108 and
 * `src/services/goal-mode-wording.ts`).
 */
export interface GoalModeStatusMessage {
  readonly type: 'goalModeStatus';
  readonly runId: string;
  readonly statement: string;
  readonly checks: readonly GoalModeStatusCheck[];
  readonly usage: {
    readonly turnsUsed: number;
    readonly elapsedMs: number;
    readonly spendDisplay: string;
  };
  readonly limits: {
    readonly maxTurns: number;
    readonly maxWallClockMs: number;
    readonly spendLimitDisplay: string;
  };
  readonly outcome: 'continue' | 'stop-budget' | 'stop-met' | 'stop-stopped';
}

/** Host to panel: the limits or statement the user submitted were refused. */
export interface GoalModeRefusedMessage {
  readonly type: 'goalModeRefused';
  readonly requestId: string;
  readonly refusal: string;
}

export type GoalModeOutboundMessage =
  GoalModeOpenMessage | GoalModeRefusedMessage | GoalModeStatusMessage;

/** The part of an open conversation panel a goal-mode message needs. */
export interface GoalModePanel {
  readonly descriptor: { readonly threadId?: string | undefined };
  readonly target: {
    readonly webview: { postMessage(message: unknown): PromiseLike<boolean> };
  };
}
