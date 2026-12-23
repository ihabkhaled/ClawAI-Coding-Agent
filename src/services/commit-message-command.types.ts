import type { CommitChange, CommitChangeScope } from '../core/commit-message.types';
import type { GitRepositoryView } from '../infrastructure/vscode-git-repositories.types';

export interface CommitMessageDependencies {
  /** Undefined when the editor's Git is switched off or missing. */
  readonly repositories: () => Promise<readonly GitRepositoryView[] | undefined>;
  readonly readChange: (
    repositoryPath: string,
    scope: CommitChangeScope,
    signal: AbortSignal,
  ) => Promise<CommitChange>;
  /** The user's own exclusions, as a test on repository-relative paths. */
  readonly exclusions: (
    repositoryPath: string,
    signal: AbortSignal,
  ) => Promise<(path: string) => boolean>;
  readonly ask: (prompt: string, signal: AbortSignal) => Promise<string>;
}

/** A change that has something in it, with the rule for what may be sent. */
export interface CommitMessageSource {
  readonly scope: CommitChangeScope;
  readonly change: CommitChange;
  readonly isExcluded: (path: string) => boolean;
}
