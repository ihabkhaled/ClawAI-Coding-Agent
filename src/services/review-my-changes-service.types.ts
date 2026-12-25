import type { ReviewDimension } from '../core/code-review.types';
import type { RoutingMode } from '../core/configuration';
import type { Finding } from '../core/findings';
import type { SubAgentGraph, SubAgentOutcome, SubAgentTask } from '../core/multi-agent-dag';
import type { ParentRoute } from './sub-agent-handover';

/** What the diff is measured against: the working tree, or the branch's own base. */
export type ReviewChangeSource = 'uncommitted' | 'branch';

/** The model every reviewer runs on; the router chooses when none is named. */
export interface ReviewModel {
  readonly provider: string;
  readonly model: string;
}

export interface ReviewMyChangesRequest {
  readonly rootKey: string;
  readonly runId: string;
  readonly epochs: SubAgentTask['epochs'];
  readonly source: ReviewChangeSource;
  /** Required when `source` is `'branch'`; ignored for `'uncommitted'`. */
  readonly baseBranch?: string;
  /** Dimensions the user asked for; all four when omitted, narrowed further by `REVIEW.md`. */
  readonly dimensions?: readonly string[];
  /** The content of a `REVIEW.md` at the workspace root, when one exists. */
  readonly reviewGuidanceMarkdown?: string;
  readonly model?: ReviewModel;
  /** The router mode the user was shown, when no model is named. */
  readonly routingMode?: RoutingMode;
}

export interface ReviewDiffResult {
  readonly diff: string;
  /** What the diff is against, for display and for the reviewers' own reads. */
  readonly baseRef: string;
  /** Files left out of the review because of their name. */
  readonly withheldFiles?: number;
  /** The change was too large to read to its end. */
  readonly truncated?: boolean;
}

/** Reads the diff this review runs over; how it is obtained is the caller's concern. */
export interface ReviewDiffPort {
  getDiff(
    request: Pick<ReviewMyChangesRequest, 'rootKey' | 'source' | 'baseBranch'>,
    signal?: AbortSignal,
  ): Promise<ReviewDiffResult>;
}

/** Runs the reviewer sub-agent graph; the ordinary sub-agent coordinator in production. */
export interface ReviewAgentRunnerPort {
  run(
    graph: SubAgentGraph,
    signal?: AbortSignal,
    admittedMaxConcurrency?: number,
    pinned?: ParentRoute,
  ): Promise<readonly SubAgentOutcome[]>;
}

/** The Problems panel adapter: the only place this feature's findings are shown. */
export interface ReviewProblemsPort {
  publish(findings: readonly Finding[]): void;
  /** Removes one finding, identified the same way `findingIdentity` would. */
  dismiss(findingKey: string): void;
  clear(): void;
}

/** Opens a fix run for one finding. */
export interface ReviewFixRunPort {
  sendToFix(finding: Finding): Promise<void>;
}

export interface ReviewCostPreview {
  readonly dimensions: readonly ReviewDimension[];
  readonly changedFileCount: number;
  readonly diffChars: number;
  readonly estimatedMaxTokens: number;
  readonly estimatedMaxToolCalls: number;
  readonly withheldFiles: number;
  readonly truncated: boolean;
}

export interface PreparedReview {
  readonly diff: string;
  readonly baseRef: string;
  readonly changedPaths: readonly string[];
  readonly dimensions: readonly ReviewDimension[];
  readonly guidanceNarrowed: boolean;
  readonly guidanceIgnoredTokens: readonly string[];
  readonly preview: ReviewCostPreview;
  /** Set when there is nothing to review: an empty diff found no changed files. */
  readonly emptyReason?: string;
}

/** A reviewer that did not finish, so its part of the change was not fully read. */
export interface IncompleteReviewer {
  readonly taskId: string;
  readonly reason: string;
}

export interface ReviewMyChangesResult {
  readonly baseRef: string;
  readonly preview: ReviewCostPreview;
  readonly findings: readonly Finding[];
  readonly rejectedOutOfScope: number;
  /** The findings behind `rejectedOutOfScope`, for the caller to withdraw elsewhere. */
  readonly rejected: readonly Finding[];
  readonly incomplete: readonly IncompleteReviewer[];
  readonly corroborated: number;
  readonly guidanceNarrowed: boolean;
  readonly emptyReason?: string;
}
