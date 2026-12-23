import type { ModelCostBand } from './model-catalog';

/** The ceilings the user sets. Each one holds for a single review of a single run. */
export interface ModelTeamLimits {
  readonly calls: number;
  /** Estimated from text length: the server does not report usage for a helper question. */
  readonly tokens: number;
  readonly rounds: number;
  readonly seconds: number;
}

export type ModelTeamStop = 'calls' | 'tokens' | 'time' | 'user';

/** Room held for one call. It is given back, corrected, by `settle`. */
export interface ModelTeamReservation {
  readonly tokens: number;
  readonly promptTokens: number;
}

export interface ModelTeamUsage {
  readonly calls: number;
  readonly tokens: number;
}

export interface ModelTeamHelper {
  readonly key: string;
  readonly provider: string;
  readonly displayName: string;
  readonly costClass?: ModelCostBand | undefined;
}

/** What helpers and the primary see of the change, already stripped and bounded. */
export interface ModelTeamBrief {
  readonly task: string;
  readonly diff: string;
  readonly changedPaths: readonly string[];
  /** Files left out: credential-shaped, excluded by the user, or unreadable headers. */
  readonly omittedFiles: number;
  readonly truncated: boolean;
}

export interface HelperFinding {
  readonly title: string;
  readonly severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  readonly confidence: 'high' | 'medium' | 'low';
  readonly path: string;
  readonly line?: number | undefined;
  readonly evidence: string;
  readonly impact: string;
  readonly fix: string;
  readonly testIdea?: string | undefined;
}

export interface HelperAnswer {
  readonly findings: readonly HelperFinding[];
  /** Entries that broke the schema or named a file outside the change. */
  readonly rejected: number;
}

export type TeamDecision = 'accepted' | 'rejected' | 'deferred';

/** Why a finding is deferred although the primary never said so. */
export type TeamDeferral = 'budget' | 'no-answer';

export interface PrimaryDecision {
  readonly decision: TeamDecision;
  readonly reason: string;
}

export interface TeamFinding extends HelperFinding, PrimaryDecision {
  readonly id: string;
  readonly helper: string;
  readonly round: number;
  readonly deferral?: TeamDeferral | undefined;
}

export interface HelperReceipt extends ModelTeamHelper {
  readonly calls: number;
  readonly tokens: number;
  readonly findings: number;
  readonly rejected: number;
  /** The last failure, in words the user can read. A failure never fails the run. */
  readonly failure?: string | undefined;
}

/** One entry of the decision log. */
export interface ModelTeamReport {
  readonly finishedAt: string;
  readonly task: string;
  readonly primary: string;
  readonly helpers: readonly HelperReceipt[];
  readonly findings: readonly TeamFinding[];
  readonly usage: ModelTeamUsage;
  readonly limits: ModelTeamLimits;
  readonly rounds: number;
  readonly changedFiles: number;
  readonly omittedFiles: number;
  readonly truncated: boolean;
  readonly stoppedBy?: ModelTeamStop | undefined;
}
