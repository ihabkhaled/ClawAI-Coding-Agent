import {
  buildReviewGraph,
  changedPathsFromDiff,
  selectReviewDimensions,
  verifyReviewFindings,
} from '../core/code-review';
import { REVIEWER_BUDGET } from '../core/code-review.constants';
import { findingIdentity } from '../core/findings';
import { applyReviewGuidance } from '../core/review-repo-guidance';

import { EMPTY_REVIEW_REASON } from './review-my-changes-service.constants';

import type { ReviewDimension } from '../core/code-review.types';
import type { Finding } from '../core/findings';
import type {
  PreparedReview,
  ReviewAgentRunnerPort,
  ReviewCostPreview,
  ReviewDiffPort,
  ReviewFixRunPort,
  ReviewMyChangesRequest,
  ReviewMyChangesResult,
  ReviewProblemsPort,
} from './review-my-changes-service.types';

/** `baseBranch` is required to review a branch against a base, and meaningless otherwise. */
function requireBaseBranch(request: ReviewMyChangesRequest): void {
  if (request.source === 'branch' && (request.baseBranch?.trim().length ?? 0) === 0) {
    throw new Error('Reviewing a branch against its base needs a base branch');
  }
}

function costPreview(
  diff: string,
  changedPaths: readonly string[],
  dimensions: readonly ReviewDimension[],
): ReviewCostPreview {
  return {
    dimensions,
    changedFileCount: changedPaths.length,
    diffChars: diff.length,
    // The ceiling each reviewer sub-agent is actually budgeted for
    // (`REVIEWER_BUDGET`), one per dimension — not a guess from the diff's
    // size, which says nothing about how much a reviewer will read or write.
    estimatedMaxTokens: dimensions.length * REVIEWER_BUDGET.maxTokens,
    estimatedMaxToolCalls: dimensions.length * REVIEWER_BUDGET.maxToolCalls,
  };
}

const emptyPreview: ReviewCostPreview = {
  dimensions: [],
  changedFileCount: 0,
  diffChars: 0,
  estimatedMaxTokens: 0,
  estimatedMaxToolCalls: 0,
};

/**
 * One command, two sources, one engine.
 *
 * Reviewing uncommitted work and reviewing a branch against its base are the
 * same review once a diff exists — `buildReviewGraph` and
 * `verifyReviewFindings` already do that work for the `runtime.review` chat
 * tool. What this adds is everything a model-invoked tool does not need: a
 * cost the user sees and can decline before any reviewer runs, `REVIEW.md`
 * guidance applied before the graph is built rather than after, and findings
 * routed to the Problems panel rather than the chat-only Findings view, each
 * one dismissable or sendable to a fix run on its own.
 */
export class ReviewMyChangesService {
  constructor(
    private readonly diffSource: ReviewDiffPort,
    private readonly agents: ReviewAgentRunnerPort,
    private readonly problems: ReviewProblemsPort,
    private readonly fixRuns: ReviewFixRunPort,
  ) {}

  /**
   * Reads the diff and computes its cost, and runs nothing yet.
   *
   * Showing the expected cost first only means something if nothing has
   * spent anything by the time it is shown — this is the step a command
   * calls to put a number in front of the user before they confirm.
   */
  async prepare(request: ReviewMyChangesRequest, signal?: AbortSignal): Promise<PreparedReview> {
    requireBaseBranch(request);
    const { diff, baseRef } = await this.diffSource.getDiff(request, signal);
    const changedPaths = changedPathsFromDiff(diff);
    if (changedPaths.length === 0) {
      return {
        diff,
        baseRef,
        changedPaths,
        dimensions: [],
        guidanceNarrowed: false,
        guidanceIgnoredTokens: [],
        preview: emptyPreview,
        emptyReason: EMPTY_REVIEW_REASON,
      };
    }
    const requested = selectReviewDimensions(request.dimensions);
    const guidance = applyReviewGuidance(request.reviewGuidanceMarkdown, requested);
    return {
      diff,
      baseRef,
      changedPaths,
      dimensions: guidance.dimensions,
      guidanceNarrowed: guidance.narrowed,
      guidanceIgnoredTokens: guidance.ignoredTokens,
      preview: costPreview(diff, changedPaths, guidance.dimensions),
    };
  }

  /**
   * Runs the reviewers for a review `prepare` already costed, and publishes
   * what they found to the Problems panel.
   */
  async run(
    prepared: PreparedReview,
    request: Pick<ReviewMyChangesRequest, 'rootKey' | 'runId' | 'epochs'>,
    signal?: AbortSignal,
  ): Promise<ReviewMyChangesResult> {
    if (prepared.changedPaths.length === 0) {
      return {
        baseRef: prepared.baseRef,
        preview: prepared.preview,
        findings: [],
        rejectedOutOfScope: 0,
        corroborated: 0,
        guidanceNarrowed: prepared.guidanceNarrowed,
        emptyReason: prepared.emptyReason ?? EMPTY_REVIEW_REASON,
      };
    }
    const graph = buildReviewGraph({
      rootKey: request.rootKey,
      runId: request.runId,
      epochs: request.epochs,
      dimensions: prepared.dimensions,
      diff: prepared.diff,
      changedPaths: prepared.changedPaths,
      baseRef: prepared.baseRef,
    });
    const outcomes = await this.agents.run(graph, signal);
    const verification = verifyReviewFindings(
      outcomes.flatMap((outcome) => outcome.findings),
      prepared.changedPaths,
    );
    this.problems.publish(verification.selection.findings);
    return {
      baseRef: prepared.baseRef,
      preview: prepared.preview,
      findings: verification.selection.findings,
      rejectedOutOfScope: verification.rejected.length,
      corroborated: verification.corroborated,
      guidanceNarrowed: prepared.guidanceNarrowed,
    };
  }

  /** Dismisses one finding; it does not reappear until the next `run`. */
  dismiss(finding: Finding): void {
    this.problems.dismiss(findingIdentity(finding));
  }

  /** Opens a fix run for one finding. */
  async sendToFix(finding: Finding): Promise<void> {
    await this.fixRuns.sendToFix(finding);
  }

  /** Clears every finding this feature published, with none of it reported as reviewed. */
  clear(): void {
    this.problems.clear();
  }
}
