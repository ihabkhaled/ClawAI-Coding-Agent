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
import type { SubAgentGraph, SubAgentOutcome } from '../core/multi-agent-dag';
import type {
  IncompleteReviewer,
  PreparedReview,
  ReviewAgentRunnerPort,
  ReviewCostPreview,
  ReviewDiffPort,
  ReviewDiffResult,
  ReviewFixRunPort,
  ReviewModel,
  ReviewMyChangesRequest,
  ReviewMyChangesResult,
  ReviewProblemsPort,
} from './review-my-changes-service.types';
import type { ParentRoute } from './sub-agent-handover';

/** `baseBranch` is required to review a branch against a base, and meaningless otherwise. */
function requireBaseBranch(request: ReviewMyChangesRequest): void {
  if (request.source === 'branch' && (request.baseBranch?.trim().length ?? 0) === 0) {
    throw new Error('Reviewing a branch against its base needs a base branch');
  }
}

/** What was left out of the diff, which matters most when nothing is left in it. */
function omissions({
  withheldFiles,
  truncated,
}: ReviewDiffResult): Pick<ReviewCostPreview, 'withheldFiles' | 'truncated'> {
  return { withheldFiles: withheldFiles ?? 0, truncated: truncated ?? false };
}

function costPreview(
  source: ReviewDiffResult,
  changedPaths: readonly string[],
  dimensions: readonly ReviewDimension[],
): ReviewCostPreview {
  return {
    dimensions,
    changedFileCount: changedPaths.length,
    diffChars: source.diff.length,
    ...omissions(source),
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
  withheldFiles: 0,
  truncated: false,
};

/**
 * Every reviewer capped at reading, on the model the user was shown.
 *
 * The chat tool lets the tests reviewer run commands; this review starts from a
 * button and promises to be read-only, so the ceiling is lowered for all of them.
 */
function readOnlyGraph(graph: SubAgentGraph, model: ReviewModel | undefined): SubAgentGraph {
  return {
    ...graph,
    tasks: graph.tasks.map((task) => ({
      ...task,
      riskCeiling: 'R0' as const,
      modelPolicy:
        model === undefined
          ? task.modelPolicy
          : {
              ...task.modelPolicy,
              allowedProviders: [model.provider],
              allowedModels: [`${model.provider}/${model.model}`],
            },
    })),
  };
}

/** The route the reviewers must take: what the user was shown, not what runs by now. */
function shownRoute({
  model,
  routingMode,
}: Pick<ReviewMyChangesRequest, 'model' | 'routingMode'>): ParentRoute | undefined {
  if (model !== undefined) return { routingMode: 'MANUAL_MODEL', ...model };
  return routingMode === undefined ? undefined : { routingMode, provider: 'AUTO', model: 'AUTO' };
}

function dimensionOf(outcome: SubAgentOutcome): string {
  return outcome.taskId.replace(/^review-/u, '');
}

/** Names the reviewer behind each finding, which is what lets agreement count. */
function findingsWithSource(outcome: SubAgentOutcome): Finding[] {
  return outcome.findings.map((finding) => ({
    ...finding,
    source: finding.source ?? dimensionOf(outcome),
  }));
}

function incompleteReviewers(outcomes: readonly SubAgentOutcome[]): IncompleteReviewer[] {
  return outcomes
    .filter((outcome) => outcome.status !== 'succeeded')
    .map((outcome) => ({
      taskId: outcome.taskId,
      reason: outcome.blocker ?? outcome.status,
    }));
}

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
    const source = await this.diffSource.getDiff(request, signal);
    const { diff, baseRef } = source;
    const changedPaths = changedPathsFromDiff(diff);
    if (changedPaths.length === 0) {
      return {
        diff,
        baseRef,
        changedPaths,
        dimensions: [],
        guidanceNarrowed: false,
        guidanceIgnoredTokens: [],
        preview: { ...emptyPreview, ...omissions(source) },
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
      preview: costPreview(source, changedPaths, guidance.dimensions),
    };
  }

  /**
   * Runs the reviewers for a review `prepare` already costed, and publishes
   * what they found to the Problems panel.
   */
  async run(
    prepared: PreparedReview,
    request: Pick<ReviewMyChangesRequest, 'rootKey' | 'runId' | 'epochs' | 'model' | 'routingMode'>,
    signal?: AbortSignal,
  ): Promise<ReviewMyChangesResult> {
    if (prepared.changedPaths.length === 0) {
      return {
        baseRef: prepared.baseRef,
        preview: prepared.preview,
        findings: [],
        rejectedOutOfScope: 0,
        rejected: [],
        incomplete: [],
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
    const outcomes = await this.agents.run(
      readOnlyGraph(graph, request.model),
      signal,
      undefined,
      shownRoute(request),
    );
    // A cancelled graph can still settle normally; half a review is not a result.
    signal?.throwIfAborted();
    const verification = verifyReviewFindings(
      outcomes.flatMap(findingsWithSource),
      prepared.changedPaths,
    );
    // The last review's findings are about code that has since changed.
    this.problems.clear();
    this.problems.publish(verification.selection.findings);
    return {
      baseRef: prepared.baseRef,
      preview: prepared.preview,
      findings: verification.selection.findings,
      rejectedOutOfScope: verification.rejected.length,
      rejected: verification.rejected,
      incomplete: incompleteReviewers(outcomes),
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
