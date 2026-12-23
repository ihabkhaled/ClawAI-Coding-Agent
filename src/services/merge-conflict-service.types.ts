import type { EditPlan } from '../core/edit-plan';
import type {
  ConflictHunk,
  ConflictHunkRefusal,
  ConflictParseFailureReason,
  ConflictProposal,
} from '../core/merge-conflict.types';

/**
 * Finds the files Git currently reports as unmerged. Backed only by the
 * read-only `conflicts` operation of `GitAgentService`: never a raw `git`
 * spawn, never a write.
 */
export interface MergeConflictGitPort {
  listConflictedFiles(rootKey: string, signal?: AbortSignal): Promise<readonly string[]>;
}

export type MergeConflictFileRead =
  | { readonly ok: true; readonly content: string }
  | { readonly ok: false; readonly reason: 'binary' | 'too-large' | 'unreadable' };

/** Reads through the workspace-guarded file adapter. Never writes. */
export interface MergeConflictFilePort {
  /** Glob patterns of files that must not reach a model. */
  excludedPatterns(rootKey: string, signal?: AbortSignal): Promise<readonly string[]>;
  readWorkingTreeFile(
    rootKey: string,
    filePath: string,
    signal?: AbortSignal,
  ): Promise<MergeConflictFileRead>;
}

/** Proposes one resolution for one hunk, with a reason, or declines. */
export interface MergeConflictResolverPort {
  propose(hunk: ConflictHunk, signal?: AbortSignal): Promise<ConflictProposal | undefined>;
}

export type MergeConflictRefusalReason =
  | ConflictParseFailureReason
  | ConflictHunkRefusal
  | 'missing-resolution'
  | 'excluded'
  | 'unreadable'
  | 'changed'
  | 'limit';

export interface MergeConflictFileRefusal {
  readonly filePath: string;
  readonly status: 'refused';
  readonly reason: MergeConflictRefusalReason;
}

export interface MergeConflictFileProposal {
  readonly filePath: string;
  readonly status: 'proposed';
  readonly hunks: readonly ConflictHunk[];
  readonly proposals: readonly ConflictProposal[];
  /**
   * Conflicts of this file the model gave no usable answer for. They keep their
   * markers; the answers that did come are kept, because they were paid for.
   */
  readonly unresolvedHunks?: number;
}

export type MergeConflictFileResult = MergeConflictFileRefusal | MergeConflictFileProposal;

export interface MergeConflictReview {
  readonly files: readonly MergeConflictFileResult[];
  /**
   * The edit to hand to `SafeEditService.previewAndApply`. Absent when nothing
   * could be proposed. Holds only the files marked `proposed`.
   */
  readonly plan?: EditPlan;
  /** The person was told how many questions it would take and said no. Nothing was asked. */
  readonly declined?: true;
}

export interface MergeConflictProgress {
  readonly filePath: string;
  /** 1-based, within the file. */
  readonly hunk: number;
  readonly hunkCount: number;
}

export interface MergeConflictReviewOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: MergeConflictProgress) => void;
  /**
   * Called once, before the first model question, with how many will be asked.
   * Each one uses the person's allowance. False ends the review with no question.
   */
  readonly confirmQuestions?: (count: number) => Promise<boolean>;
}
