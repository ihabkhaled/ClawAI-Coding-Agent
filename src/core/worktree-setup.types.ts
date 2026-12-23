/** A git-ignored file the include file names, as it was when it was listed. */
export interface CopyCandidate {
  /** Relative to the repository, with `/` separators. */
  readonly path: string;
  readonly size: number;
  readonly modifiedMs: number;
}

export type LeftOutReason =
  'secret' | 'too-large' | 'too-many' | 'link' | 'not-ignored' | 'changed' | 'exists' | 'failed';

export interface LeftOutFile {
  readonly path: string;
  readonly reason: LeftOutReason;
}

export interface CopyPlan {
  readonly files: readonly CopyCandidate[];
  readonly leftOut: readonly LeftOutFile[];
}

export type IncludeScan =
  /** The repository has no include file. */
  | { readonly kind: 'none' }
  /** There is one, and it cannot be used as it is. */
  | { readonly kind: 'unusable' }
  | {
      readonly kind: 'found';
      readonly candidates: readonly CopyCandidate[];
      readonly leftOut: readonly LeftOutFile[];
    };

export interface CopyReport {
  readonly copied: readonly string[];
  readonly leftOut: readonly LeftOutFile[];
}

/** One entry of `git worktree list --porcelain`. */
export interface ListedWorktree {
  readonly path: string;
  readonly branch?: string;
  readonly locked: boolean;
}

/** Why a worktree must stay. */
export type WorktreeBlocker =
  'in-use' | 'locked' | 'uncommitted' | 'unpushed' | 'nested-repository' | 'unreadable';

export interface AgentWorktree {
  readonly path: string;
  readonly branch?: string;
  /** Absent when the worktree holds nothing that removing it would lose. */
  readonly blocker?: WorktreeBlocker;
}

export type WorktreeRemoval =
  | { readonly removed: true; readonly unlinked: number }
  | { readonly removed: false; readonly blocker: WorktreeBlocker };
