import type { TeamDecision } from '../core/model-team.types';

export interface ModelTeamPanelFinding {
  readonly title: string;
  readonly place: string;
  readonly helper: string;
  readonly severity: string;
  readonly decision: TeamDecision;
  readonly decisionLabel: string;
  readonly reason: string;
}

/** What the panel draws. Every word is already translated; the script adds none. */
export interface ModelTeamPanelState {
  readonly visible: boolean;
  readonly running: boolean;
  readonly status: string;
  readonly notes: readonly string[];
  readonly findings: readonly ModelTeamPanelFinding[];
  readonly canFix: boolean;
}
