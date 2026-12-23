import type { GitReceipt } from '../core/git-operation';

export interface ReviewDiffSourceDependencies {
  readonly git: {
    execute(candidate: unknown, signal?: AbortSignal): Promise<GitReceipt>;
  };
  /**
   * Whether the folder is the top of its repository. Git names files from the top, so in a
   * subfolder the findings would point at files that do not exist and the diff would reach
   * files outside the folder; such a review is refused.
   */
  readonly isRepositoryTop: (rootKey: string) => Promise<boolean>;
  /** The commit the current branch left `baseBranch` at; undefined when there is none. */
  readonly mergeBase: (
    rootKey: string,
    baseBranch: string,
    signal?: AbortSignal,
  ) => Promise<string | undefined>;
}
