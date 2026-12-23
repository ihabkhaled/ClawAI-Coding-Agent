import * as vscode from 'vscode';

import { reviewableDiff } from '../core/review-diff';
import { REVIEW_DIFF_READ_LIMIT } from '../core/review-diff.constants';

import type { ReviewDiffSourceDependencies } from './review-diff-source.types';
import type {
  ReviewDiffPort,
  ReviewDiffResult,
  ReviewMyChangesRequest,
} from './review-my-changes-service.types';

/**
 * The change to review, read through the same Git service the agent's tools use.
 *
 * Both choices end at the files as they are on disk now, so a branch review also
 * covers work that is not committed yet: that is what is about to be pushed.
 */
export class ReviewDiffSource implements ReviewDiffPort {
  constructor(private readonly dependencies: ReviewDiffSourceDependencies) {}

  async getDiff(
    request: Pick<ReviewMyChangesRequest, 'rootKey' | 'source' | 'baseBranch'>,
    signal?: AbortSignal,
  ): Promise<ReviewDiffResult> {
    const { rootKey } = request;
    if (!(await this.dependencies.isRepositoryTop(rootKey))) {
      throw new Error(
        vscode.l10n.t(
          'Open the top folder of the repository to review its changes. This folder is inside one.',
        ),
      );
    }
    const baseRef =
      request.source === 'branch'
        ? await this.branchPoint(rootKey, request.baseBranch ?? '', signal)
        : 'HEAD';
    const { git } = this.dependencies;
    const changes = await git.execute({ rootKey, operation: 'diff', ref: baseRef }, signal);
    const status = await git.execute({ rootKey, operation: 'status' }, signal);
    return {
      ...reviewableDiff(changes.output, status.output),
      baseRef,
      truncated: changes.output.length >= REVIEW_DIFF_READ_LIMIT,
    };
  }

  private async branchPoint(
    rootKey: string,
    baseBranch: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const commit = await this.dependencies.mergeBase(rootKey, baseBranch, signal);
    if (commit === undefined) {
      throw new Error(vscode.l10n.t('No common commit with {0} was found.', baseBranch));
    }
    return commit;
  }
}
