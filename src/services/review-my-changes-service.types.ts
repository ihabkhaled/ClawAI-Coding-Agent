import type { ReviewDimension } from '../core/code-review.types';
import type { Finding } from '../core/findings';
import type { SubAgentGraph, SubAgentOutcome, SubAgentTask } from '../core/multi-agent-dag';

/** What the diff is measured against: the working tree, or the branch's own base. */
export type ReviewChangeSource = 'uncommitted' | 'branch';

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
}

export interface ReviewDiffResult {
  readonly diff: string;
  /** What the diff is against, for display and for the reviewers' own reads. */
  readonly baseRef: string;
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
  run(graph: SubAgentGraph, signal?: AbortSignal): Promise<readonly SubAgentOutcome[]>;
}

/** The Problems panel adapter: the only place this feature's findings are shown. */
export interface ReviewProblemsPort {
  publish(findings: readonly Finding[]): void;
  /** Removes one finding, identified the same way `findingIdentity` would. */
  dismiss(findingKey: string): void;
  clear(): void;
}

/** Opens a fix run for one finding; a stub until item 3 (Fix with ClawAI) exists. */
export interface ReviewFixRunPort {
  sendToFix(finding: Finding): Promise<void>;
}

export interface ReviewCostPreview {
  readonly dimensions: readonly ReviewDimension[];
  readonly changedFileCount: number;
  readonly diffChars: number;
  readonly estimatedMaxTokens: number;
  readonly estimatedMaxToolCalls: number;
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

export interface ReviewMyChangesResult {
  readonly baseRef: string;
  readonly preview: ReviewCostPreview;
  readonly findings: readonly Finding[];
  readonly rejectedOutOfScope: number;
  readonly corroborated: number;
  readonly guidanceNarrowed: boolean;
  readonly emptyReason?: string;
}
