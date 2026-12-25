import { describeAfterEdit } from '../core/after-edit-checks';
import { AppliedFeed } from '../core/applied-feed';
import { splitReviewChanges } from '../core/edit-review';
import { WorkspaceMutationGate } from '../core/workspace-mutation-gate';

import { HunkReviewBoard } from './hunk-review-board';
import { formatReviewedPlan, watchReview } from './safe-edit-aftercare';
import { alignReviewedPlan, settleReviewedPlan } from './safe-edit-service-review';
import { assertSmallPatchIsNonDestructive, parseSmallPatchPolicy } from './small-patch-safety';

import type { ReviewChange } from '../core/edit-hunks.types';
import type { EditPlan, WorkspaceCommand } from '../core/edit-plan';
import type { PreviewEdits } from '../core/preview-edits';
import type { AfterEditPort, AfterEditWatch } from './after-edit-service.types';
import type { ReviewedPlan } from './safe-edit-service-review';
import type { SessionControlPort } from './session-control.types';

export interface EditPreview {
  path: string;
  rootKey?: string;
  rootUri?: string;
  before: string | null;
  after: string | null;
  /** Set when the path is a link that lands on a protected file, which its spelling does not show. */
  protectedTarget?: string;
}

export interface EditReview {
  workspaceFolderUri: string;
  previews: EditPreview[];
}

export interface WorkspaceEditPort {
  execute?(
    command: WorkspaceCommand,
    signal: AbortSignal,
  ): Promise<{ exitCode: number | undefined }>;
  isTrusted(): boolean;
  preview(plan: EditPlan): Promise<EditReview>;
  applyAtomically(plan: EditPlan, review: EditReview, signal?: AbortSignal): Promise<boolean>;
  undoLast?(): Promise<boolean>;
  /** The edit applied with `previous` now reads as `review`; undo has to expect that. */
  amendLast?(previous: EditReview, plan: EditPlan, review: EditReview): void;
}

export interface SafeEditResult {
  applied: boolean;
  previewId?: string;
  previews: EditPreview[];
  /** What the reviewer refused, one by one. Absent when nothing was. */
  rejected?: readonly ReviewChange[];
  /** The plan as it was written. Present only when the review or the formatter changed it. */
  plan?: EditPlan;
  /** How many new errors the editor reports in the written files. Absent when none. */
  newErrors?: number;
  /** What the model has to be told about the written files with its next message. */
  modelNote?: string;
}

interface AppliedEdit {
  readonly result: SafeEditResult;
  readonly formatted: readonly string[];
  readonly watch?: AfterEditWatch | undefined;
}

export interface EditConfirmation {
  approved: boolean;
  previewId: string;
  /** Corrections the reviewer made in the preview, keyed by path. */
  edits?: PreviewEdits;
}

function confirmationResult(confirmation: boolean | EditConfirmation): {
  approved: boolean;
  previewId?: string;
  edits: PreviewEdits;
} {
  return typeof confirmation === 'boolean'
    ? { approved: confirmation, edits: new Map() }
    : {
        approved: confirmation.approved,
        previewId: confirmation.previewId,
        edits: confirmation.edits ?? new Map(),
      };
}

function editResult(
  applied: boolean,
  previews: EditPreview[],
  previewId?: string,
  rejected: readonly ReviewChange[] = [],
): SafeEditResult {
  return {
    applied,
    ...(previewId === undefined ? {} : { previewId }),
    previews,
    ...(rejected.length === 0 ? {} : { rejected }),
  };
}

export class SafeEditService {
  /** Every reviewed edit that reached the workspace, as it was written. */
  readonly onDidApply = new AppliedFeed<EditReview>();
  /** Set by the after-edit feature. Without it an edit is only written. */
  aftercare: AfterEditPort | undefined;

  constructor(
    private readonly workspace: WorkspaceEditPort,
    private readonly confirm: (
      previews: EditPreview[],
      summary: string,
      session?: SessionControlPort,
      signal?: AbortSignal,
    ) => Promise<boolean | EditConfirmation>,
    private readonly mutationGate = new WorkspaceMutationGate(),
    /** The change-by-change decisions of the review that is open now. */
    readonly hunkReviews = new HunkReviewBoard(),
  ) {}

  async previewAndApply(
    plan: EditPlan,
    signal?: AbortSignal,
    session?: SessionControlPort,
    prompt = '',
  ): Promise<SafeEditResult> {
    const operationSignal = signal ?? new AbortController().signal;
    const { result, formatted, watch } = await this.mutationGate.runExclusive(operationSignal, () =>
      this.previewAndApplyExclusive(plan, signal, session, prompt),
    );
    // Outside the lock: waiting for a language server must not hold up another edit.
    const report = await watch?.finish(signal);
    const modelNote = describeAfterEdit(report, formatted);
    return {
      ...result,
      ...(report === undefined || report.total === 0 ? {} : { newErrors: report.total }),
      ...(modelNote === undefined ? {} : { modelNote }),
    };
  }

  /**
   * The same review for a change another engine will write: each change can be
   * kept or rejected, under the same lock, so one review is open at a time.
   * Undefined when the reviewer said no.
   */
  reviewProposal(
    proposed: ReviewedPlan,
    ask: () => Promise<{ approved: boolean; edits: PreviewEdits }>,
    signal?: AbortSignal,
  ): Promise<{ aligned: ReviewedPlan; settled: ReviewedPlan; rejected: number } | undefined> {
    return this.mutationGate.runExclusive(signal ?? new AbortController().signal, async () => {
      const aligned = alignReviewedPlan(proposed.plan, proposed.review);
      const changes = splitReviewChanges(aligned.review.previews);
      const reviewId = this.hunkReviews.open(changes);
      try {
        const { approved, edits } = await ask();
        if (!approved) return undefined;
        const rejected = this.hunkReviews.rejectedIn(reviewId);
        return {
          aligned,
          settled: settleReviewedPlan(aligned, changes, rejected, edits),
          rejected: rejected.size,
        };
      } finally {
        this.hunkReviews.close(reviewId);
      }
    });
  }

  execute(
    command: WorkspaceCommand,
    signal: AbortSignal,
  ): Promise<{ exitCode: number | undefined }> {
    return this.mutationGate.runExclusive(signal, () => {
      if (this.workspace.execute === undefined) {
        throw new Error('ClawAI command execution is unavailable.');
      }
      return this.workspace.execute(command, signal);
    });
  }

  undoLast(signal?: AbortSignal): Promise<boolean> {
    const operationSignal = signal ?? new AbortController().signal;
    return this.mutationGate.runExclusive(
      operationSignal,
      () => this.workspace.undoLast?.() ?? Promise.resolve(false),
    );
  }

  private async previewAndApplyExclusive(
    plan: EditPlan,
    signal?: AbortSignal,
    session?: SessionControlPort,
    prompt = '',
  ): Promise<AppliedEdit> {
    signal?.throwIfAborted();
    if (!this.workspace.isTrusted()) {
      throw new Error('Trust this workspace before applying ClawAI changes.');
    }
    const proposed = alignReviewedPlan(plan, await this.workspace.preview(plan));
    const { previews } = proposed.review;
    const policy = parseSmallPatchPolicy(prompt);
    for (const preview of previews) {
      assertSmallPatchIsNonDestructive(preview.before, preview.after, preview.path, policy);
    }
    signal?.throwIfAborted();
    // Runs while the user reads the review, so it costs no waiting. It never rejects.
    const watching = watchReview(proposed.review, this.aftercare, signal);
    const { confirmation, changes, rejectedIds } = await this.review(
      previews,
      plan.summary,
      session,
      signal,
    );
    signal?.throwIfAborted();
    const { approved, previewId, edits } = confirmationResult(confirmation);
    if (!approved) {
      return { result: editResult(false, previews, previewId), formatted: [] };
    }
    if (!this.workspace.isTrusted()) {
      throw new Error('Workspace trust changed before the edit could be applied.');
    }
    // Rejections and corrections are folded in here, after the approval and
    // before the write. The before-state stays the one that was reviewed, so a
    // file that changed since then is refused by the transaction, never merged.
    const settled = settleReviewedPlan(proposed, changes, rejectedIds, edits);
    const rejected = changes.filter((change) => rejectedIds.has(change.id));
    if (settled.plan.files.length === 0 && rejected.length > 0) {
      return { result: editResult(false, previews, previewId, rejected), formatted: [] };
    }
    const { applied, written, ...aftercare } = await this.write(settled, watching, signal);
    return {
      result: {
        ...editResult(applied, written.review.previews, previewId, rejected),
        ...(written === proposed ? {} : { plan: written.plan }),
      },
      ...aftercare,
    };
  }

  /** Writes and formats as one step, and keeps the undo entry equal to what is on disk. */
  private async write(
    settled: ReviewedPlan,
    watching: Promise<AfterEditWatch | undefined>,
    signal?: AbortSignal,
  ): Promise<Omit<AppliedEdit, 'result'> & { applied: boolean; written: ReviewedPlan }> {
    const watch = await watching;
    const applied = await this.workspace.applyAtomically(settled.plan, settled.review, signal);
    if (!applied) return { applied, written: settled, formatted: [] };
    const { reviewed, formatted } = await formatReviewedPlan(settled, this.aftercare, signal);
    if (reviewed !== settled) {
      this.workspace.amendLast?.(settled.review, reviewed.plan, reviewed.review);
    }
    await this.onDidApply.announce(reviewed.review);
    return { applied, written: reviewed, formatted, watch };
  }

  /** Asks for the decision while each change can also be kept or rejected on its own. */
  private async review(
    previews: EditPreview[],
    summary: string,
    session?: SessionControlPort,
    signal?: AbortSignal,
  ): Promise<{
    confirmation: boolean | EditConfirmation;
    changes: readonly ReviewChange[];
    rejectedIds: ReadonlySet<string>;
  }> {
    const changes = splitReviewChanges(previews);
    const reviewId = this.hunkReviews.open(changes);
    try {
      const confirmation = await this.confirm(previews, summary, session, signal);
      return { confirmation, changes, rejectedIds: this.hunkReviews.rejectedIn(reviewId) };
    } finally {
      this.hunkReviews.close(reviewId);
    }
  }
}
