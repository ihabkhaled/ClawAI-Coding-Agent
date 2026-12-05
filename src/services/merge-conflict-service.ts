import { applyConflictResolutions, parseConflictMarkers } from '../core/merge-conflict';

import type { EditPlan } from '../core/edit-plan';
import type {
  ConflictHunk,
  ConflictParseFailureReason,
  ConflictProposal,
} from '../core/merge-conflict.types';

/**
 * Finds the files Git currently reports as unmerged.
 *
 * The only implementation of this a caller should wire in is one backed by
 * the existing `workspace.git` tool's read-only `conflicts` operation (see
 * `src/infrastructure/git-tool-executor.ts` and `GitAgentService`) — never a
 * raw `git` spawn, and never a write operation.
 */
export interface MergeConflictGitPort {
  listConflictedFiles(rootKey: string, signal?: AbortSignal): Promise<readonly string[]>;
}

/** Reads a conflicted file's current working-tree text. Never writes. */
export interface MergeConflictFilePort {
  readWorkingTreeFile(rootKey: string, filePath: string, signal?: AbortSignal): Promise<string>;
}

/**
 * Proposes one resolution for one hunk, with a reason, or declines.
 *
 * Deliberately a port rather than a concrete model call: which model, which
 * cost class, and which approval surface asks it are wiring decisions for a
 * later wave (see the backlog research's open questions on model routing and
 * cost), not something this service should guess at.
 */
export interface MergeConflictResolverPort {
  propose(hunk: ConflictHunk, signal?: AbortSignal): Promise<ConflictProposal | undefined>;
}

export type MergeConflictFileStatus = 'proposed' | 'refused';

export type MergeConflictRefusalReason = ConflictParseFailureReason | 'missing-resolution';

export interface MergeConflictFileResult {
  readonly filePath: string;
  readonly status: MergeConflictFileStatus;
  readonly reason?: MergeConflictRefusalReason;
  readonly proposals?: readonly ConflictProposal[];
}

export interface MergeConflictReview {
  readonly files: readonly MergeConflictFileResult[];
  /**
   * The reviewed edit to hand to `SafeEditService.previewAndApply`. Absent
   * when nothing could be proposed. Covers only the files this review
   * marked `proposed` — a refused file is reported, never silently edited.
   */
  readonly plan?: EditPlan;
}

function summary(fileCount: number): string {
  return fileCount === 1
    ? 'Resolve 1 merge conflict'
    : `Resolve ${String(fileCount)} merge conflicts`;
}

async function proposeFile(
  filePath: string,
  content: string,
  resolver: MergeConflictResolverPort,
  signal: AbortSignal | undefined,
): Promise<
  | { readonly status: 'refused'; readonly reason: MergeConflictRefusalReason }
  | {
      readonly status: 'proposed';
      readonly proposals: ConflictProposal[];
      readonly content: string;
    }
> {
  const parsed = parseConflictMarkers(filePath, content);
  if (!parsed.ok) return { status: 'refused', reason: parsed.reason };

  const proposals: ConflictProposal[] = [];
  const byHunkId = new Map<string, ConflictProposal>();
  for (const hunk of parsed.file.hunks) {
    signal?.throwIfAborted();
    // Resolved one hunk at a time, in order: a later hunk's prompt can
    // reasonably point back at an earlier hunk's accepted resolution.
    const proposal = await resolver.propose(hunk, signal);
    if (proposal === undefined) return { status: 'refused', reason: 'missing-resolution' };
    proposals.push(proposal);
    byHunkId.set(hunk.id, proposal);
  }
  return {
    status: 'proposed',
    proposals,
    content: applyConflictResolutions(content, parsed.file.hunks, byHunkId),
  };
}

/**
 * Lists Git's conflicted files, proposes a reviewed resolution per hunk, and
 * builds the result as an edit plan for the user's own approval.
 *
 * This service never stages, commits, or continues a merge or rebase — it
 * has no dependency capable of a Git write, only a read-only conflict
 * listing and a working-tree file read. Applying the plan it returns, and
 * continuing the merge afterwards, are both separate, explicitly approved
 * steps outside this class.
 */
export class MergeConflictService {
  constructor(
    private readonly git: MergeConflictGitPort,
    private readonly files: MergeConflictFilePort,
    private readonly resolver: MergeConflictResolverPort,
  ) {}

  async review(rootKey: string, signal?: AbortSignal): Promise<MergeConflictReview> {
    const conflictedPaths = await this.git.listConflictedFiles(rootKey, signal);
    const results: MergeConflictFileResult[] = [];
    const planFiles: EditPlan['files'] = [];

    for (const filePath of conflictedPaths) {
      signal?.throwIfAborted();
      // Files are reviewed one at a time, not in parallel, so the model
      // calls a resolver makes per hunk stay ordered and legible.
      const content = await this.files.readWorkingTreeFile(rootKey, filePath, signal);
      const outcome = await proposeFile(filePath, content, this.resolver, signal);
      if (outcome.status === 'refused') {
        results.push({ filePath, status: 'refused', reason: outcome.reason });
        continue;
      }
      results.push({ filePath, status: 'proposed', proposals: outcome.proposals });
      planFiles.push({ rootKey, path: filePath, operation: 'update', content: outcome.content });
    }

    const plan: EditPlan | undefined =
      planFiles.length === 0 ? undefined : { summary: summary(planFiles.length), files: planFiles };
    return { files: results, ...(plan === undefined ? {} : { plan }) };
  }
}
