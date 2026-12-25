import { applyExactHunks } from '../core/file-transaction';
import { reviewedKey } from '../core/reviewed-transaction';
import {
  toolTransaction,
  workspaceFilesystemToolDefinition,
} from '../infrastructure/vscode-filesystem-tool-executor';

import { RUNTIME_REVIEWED_CALLS_KEPT } from './runtime-edit-review.constants';
import { assertSmallPatchIsNonDestructive, parseSmallPatchPolicy } from './small-patch-safety';

import type { FileTransactionOperation } from '../core/file-transaction';
import type {
  PreparedContent,
  ReviewedChangeSource,
  ReviewedContents,
} from '../core/reviewed-transaction.types';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { EditReviewPorts, RuntimeEditReviewer } from './runtime-edit-review.types';
import type { ReviewedPlan } from './safe-edit-service-review';

const REVIEWABLE_OPERATIONS: ReadonlySet<string> = new Set(['create', 'update', 'patch', 'delete']);

/** Whether a call writes text files, which the approval card can show as a diff. */
export function isReviewableEdit(toolName: string, operation: string): boolean {
  return (
    toolName === workspaceFilesystemToolDefinition.name && REVIEWABLE_OPERATIONS.has(operation)
  );
}

function proposedText(operation: FileTransactionOperation, before: string | null): string | null {
  if (operation.kind === 'create' || operation.kind === 'update') return operation.content;
  if (operation.kind === 'patch') return applyExactHunks(before ?? '', operation.hunks);
  return null;
}

/**
 * The editable diff and the keep-or-reject list for a Runtime V2 file change,
 * behind the ordinary approval card. It writes nothing: the file tool takes the
 * decision and writes through the same checked transaction as always.
 */
export class RuntimeEditReview implements ReviewedChangeSource {
  private ports: EditReviewPorts | undefined;
  private readonly decided = new Map<string, ReviewedContents>();

  /** Read at call time: the studio's file adapter is made after this. */
  constructor(private readonly reviewer: () => RuntimeEditReviewer) {}

  /** The panel's review surfaces exist after the studio does. */
  attach(ports: EditReviewPorts): void {
    this.ports = ports;
  }

  /** A "ONE FILE ONLY: small patch" request refuses a rewrite that drops most of a file. */
  assertWithinRequest(runId: string, prepared: readonly PreparedContent[]): void {
    const input = this.ports?.requestOf(runId);
    const policy = parseSmallPatchPolicy(input?.request ?? input?.prompt ?? '');
    for (const { operation, before, afterText } of prepared) {
      assertSmallPatchIsNonDestructive(
        before.text ?? null,
        afterText ?? null,
        operation.path,
        policy,
      );
    }
  }

  take(invocationId: string): ReviewedContents | undefined {
    const contents = this.decided.get(invocationId);
    this.decided.delete(invocationId);
    return contents;
  }

  /** Asks `ask`, with the change staged for review when the call writes files. */
  async around(
    invocation: ToolInvocation,
    signal: AbortSignal | undefined,
    ask: () => Promise<boolean>,
  ): Promise<boolean> {
    const { ports } = this;
    if (ports === undefined || !isReviewableEdit(invocation.toolName, invocation.operation)) {
      return ask();
    }
    const proposed = await this.propose(invocation, signal);
    if (proposed === undefined) {
      // Never leave an earlier diff behind the Review button of this card.
      ports.diff.stage([]);
      return ask();
    }
    const outcome = await ports.edits.reviewProposal(
      proposed,
      async () => {
        const previewId = ports.diff.stage(proposed.review.previews);
        const approved = await ask();
        return { approved, edits: approved ? ports.diff.edits(previewId) : new Map() };
      },
      signal,
    );
    if (outcome === undefined) return false;
    // Against the aligned proposal: new line endings alone are not the reviewer's change.
    const contents = decisions(outcome.aligned, outcome.settled);
    // Everything rejected is a refusal, not an empty write.
    if (outcome.rejected > 0 && outcome.settled.plan.files.length === 0) return false;
    if (contents.size > 0) this.remember(invocation.invocationId, contents);
    return true;
  }

  private remember(invocationId: string, contents: ReviewedContents): void {
    this.decided.set(invocationId, contents);
    for (const oldest of this.decided.keys()) {
      if (this.decided.size <= RUNTIME_REVIEWED_CALLS_KEPT) break;
      this.decided.delete(oldest);
    }
  }

  /** Before and after of each file, or undefined when the call cannot be shown; the tool then refuses it itself. */
  private async propose(
    invocation: ToolInvocation,
    signal: AbortSignal | undefined,
  ): Promise<ReviewedPlan | undefined> {
    try {
      const { operations, summary } = toolTransaction(invocation, this.reviewer());
      const files: ReviewedPlan['plan']['files'] = [];
      const previews: ReviewedPlan['review']['previews'] = [];
      for (const operation of operations) {
        const snapshot = await this.reviewer().snapshot(operation, signal);
        const before = snapshot.text ?? null;
        const after = proposedText(operation, before);
        const { path, rootKey } = operation;
        files.push({
          path,
          rootKey,
          operation: after === null ? 'delete' : before === null ? 'create' : 'update',
          ...(after === null ? {} : { content: after }),
        });
        previews.push({ path, rootKey, before, after });
      }
      return { plan: { summary, files }, review: { workspaceFolderUri: '', previews } };
    } catch {
      signal?.throwIfAborted();
      return undefined;
    }
  }
}

/** Only what differs from the proposal: a file left as proposed is written by the call as it is. */
function decisions(proposed: ReviewedPlan, settled: ReviewedPlan): ReviewedContents {
  const kept = new Map(
    settled.review.previews.map((preview) => [
      reviewedKey(preview.rootKey ?? '', preview.path),
      preview.after,
    ]),
  );
  const contents = new Map<string, string | null>();
  for (const preview of proposed.review.previews) {
    const key = reviewedKey(preview.rootKey ?? '', preview.path);
    if (!kept.has(key)) contents.set(key, null);
    else if (kept.get(key) !== preview.after) contents.set(key, kept.get(key) ?? null);
  }
  return contents;
}
