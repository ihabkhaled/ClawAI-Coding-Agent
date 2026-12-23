import { excludeGlob } from '../core/exclude-glob';
import { applyConflictResolutions, parseConflictMarkers } from '../core/merge-conflict';
import { conflictHunkRefusal } from '../core/merge-conflict-prompt';
import {
  MAX_CONFLICT_FILES_PER_REVIEW,
  MAX_CONFLICT_HUNKS_PER_REVIEW,
} from '../core/merge-conflict.constants';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from '../core/workspace-path-policy';

import type { EditPlan } from '../core/edit-plan';
import type { ExcludeGlob } from '../core/exclude-glob';
import type { ConflictHunk, ConflictProposal } from '../core/merge-conflict.types';
import type {
  MergeConflictFilePort,
  MergeConflictFileRefusal,
  MergeConflictFileResult,
  MergeConflictGitPort,
  MergeConflictRefusalReason,
  MergeConflictResolverPort,
  MergeConflictReview,
  MergeConflictReviewOptions,
} from './merge-conflict-service.types';

interface PreparedFile {
  readonly filePath: string;
  readonly content: string;
  readonly hunks: readonly ConflictHunk[];
}

interface ResolvedFile {
  readonly filePath: string;
  readonly before: string;
  readonly after: string;
  readonly hunks: readonly ConflictHunk[];
  readonly proposals: readonly ConflictProposal[];
  readonly unresolvedHunks: number;
}

interface ReviewRun {
  readonly rootKey: string;
  readonly excluded: readonly ExcludeGlob[];
  readonly options: MergeConflictReviewOptions;
  hunksLeft: number;
}

function summary(fileCount: number): string {
  return fileCount === 1
    ? 'Resolve merge conflicts in 1 file'
    : `Resolve merge conflicts in ${String(fileCount)} files`;
}

function refused(filePath: string, reason: MergeConflictRefusalReason): MergeConflictFileRefusal {
  return { filePath, status: 'refused', reason };
}

/** Why a path is never even read. */
function pathRefusal(
  filePath: string,
  excluded: readonly ExcludeGlob[],
): MergeConflictRefusalReason | undefined {
  if (!isSafeRelativeWorkspacePath(filePath)) return 'sensitive';
  const normalized = normalizeWorkspacePath(filePath);
  return excluded.some((pattern) => pattern.test(normalized)) ? 'excluded' : undefined;
}

/**
 * Lists Git's conflicted files, proposes a resolution per hunk, and builds the
 * result as an edit plan for the user's own approval.
 *
 * It never stages, commits, or continues a merge or rebase: its only Git
 * dependency is a read-only listing. Applying the plan is a separate, approved
 * step outside this class.
 */
export class MergeConflictService {
  constructor(
    private readonly git: MergeConflictGitPort,
    private readonly files: MergeConflictFilePort,
    private readonly resolver: MergeConflictResolverPort,
  ) {}

  async review(
    rootKey: string,
    options: MergeConflictReviewOptions = {},
  ): Promise<MergeConflictReview> {
    const { signal } = options;
    const conflicted = await this.git.listConflictedFiles(rootKey, signal);
    if (conflicted.length === 0) return { files: [] };
    const patterns = await this.files.excludedPatterns(rootKey, signal);
    const run: ReviewRun = {
      rootKey,
      excluded: patterns.map(excludeGlob),
      options,
      hunksLeft: MAX_CONFLICT_HUNKS_PER_REVIEW,
    };
    const prepared: (PreparedFile | MergeConflictFileRefusal)[] = [];
    for (const [index, filePath] of conflicted.entries()) {
      signal?.throwIfAborted();
      prepared.push(
        index < MAX_CONFLICT_FILES_PER_REVIEW
          ? await this.prepareFile(filePath, run)
          : refused(filePath, 'limit'),
      );
    }
    // Reading and screening cost nothing; the questions do, so the person hears the count first.
    const questions = prepared.reduce(
      (sum, file) => sum + ('hunks' in file ? file.hunks.length : 0),
      0,
    );
    if (questions > 0 && options.confirmQuestions !== undefined) {
      if (!(await options.confirmQuestions(questions))) return { files: [], declined: true };
    }
    const outcomes: (ResolvedFile | MergeConflictFileRefusal)[] = [];
    for (const file of prepared) {
      signal?.throwIfAborted();
      // One file and one hunk at a time, so progress is legible and a cancel
      // stops before the next model question.
      outcomes.push('hunks' in file ? await this.resolveFile(file, run) : file);
    }
    return this.assemble(outcomes, run);
  }

  /** Reads, parses and screens one file, with no model question. */
  private async prepareFile(
    filePath: string,
    run: ReviewRun,
  ): Promise<PreparedFile | MergeConflictFileRefusal> {
    const { signal } = run.options;
    const blocked = pathRefusal(filePath, run.excluded);
    if (blocked !== undefined) return refused(filePath, blocked);
    const read = await this.files.readWorkingTreeFile(run.rootKey, filePath, signal);
    if (!read.ok) return refused(filePath, read.reason);
    const parsed = parseConflictMarkers(filePath, read.content);
    if (!parsed.ok) return refused(filePath, parsed.reason);
    const { hunks } = parsed.file;
    // Every hunk is screened before the first question: a file that holds a
    // secret or hidden text is refused whole, so nothing of it is sent.
    const unsafe = hunks.map(conflictHunkRefusal).find((reason) => reason !== undefined);
    if (unsafe !== undefined) return refused(filePath, unsafe);
    if (hunks.length > run.hunksLeft) return refused(filePath, 'limit');
    run.hunksLeft -= hunks.length;
    return { filePath, content: read.content, hunks };
  }

  /**
   * Asks one question per conflict, in order. A conflict the model gives no
   * usable answer for ends the questions for that file, and the answers already
   * paid for are kept: the unanswered conflicts keep their markers.
   */
  private async resolveFile(
    file: PreparedFile,
    run: ReviewRun,
  ): Promise<ResolvedFile | MergeConflictFileRefusal> {
    const { signal, onProgress } = run.options;
    const { filePath, content, hunks } = file;
    const proposals = new Map<string, ConflictProposal>();
    for (const [index, hunk] of hunks.entries()) {
      signal?.throwIfAborted();
      onProgress?.({ filePath, hunk: index + 1, hunkCount: hunks.length });
      const proposal = await this.resolver.propose(hunk, signal);
      if (proposal === undefined) break;
      proposals.set(hunk.id, proposal);
    }
    if (proposals.size === 0) return refused(filePath, 'missing-resolution');
    return {
      filePath,
      before: content,
      after: applyConflictResolutions(content, hunks, proposals),
      hunks,
      proposals: [...proposals.values()],
      unresolvedHunks: hunks.length - proposals.size,
    };
  }

  /**
   * The model questions can take minutes and the plan replaces whole files, so
   * a file edited in the meantime is dropped instead of being overwritten.
   */
  private async assemble(
    outcomes: readonly (ResolvedFile | MergeConflictFileRefusal)[],
    run: ReviewRun,
  ): Promise<MergeConflictReview> {
    const { signal } = run.options;
    const files: MergeConflictFileResult[] = [];
    const planFiles: EditPlan['files'] = [];
    for (const outcome of outcomes) {
      if ('status' in outcome) {
        files.push(outcome);
        continue;
      }
      const { filePath, hunks, proposals } = outcome;
      signal?.throwIfAborted();
      const now = await this.files.readWorkingTreeFile(run.rootKey, filePath, signal);
      if (!now.ok || now.content !== outcome.before) {
        files.push(refused(filePath, 'changed'));
        continue;
      }
      files.push({
        filePath,
        status: 'proposed',
        hunks,
        proposals,
        ...(outcome.unresolvedHunks > 0 ? { unresolvedHunks: outcome.unresolvedHunks } : {}),
      });
      // No `rootKey`: in an edit plan that names an external output folder.
      // Without it the edit lands in the selected workspace folder.
      planFiles.push({ path: filePath, operation: 'update', content: outcome.after });
    }
    signal?.throwIfAborted();
    if (planFiles.length === 0) return { files };
    return { files, plan: { summary: summary(planFiles.length), files: planFiles } };
  }
}
