import { samePath } from './worktree-links';

/** A worktree the agent has just made and nobody works in yet. */
export interface CreatedWorktree {
  /** The checkout it was made from. */
  readonly source: string;
  readonly path: string;
  /** The key a command uses to run inside it. */
  readonly rootKey: string;
}

type PrepareWorktree = (created: CreatedWorktree, signal: AbortSignal) => Promise<void>;

/**
 * Where the two places that make worktrees meet the feature that prepares them.
 *
 * It also remembers which worktrees are being worked in, so clean-up in this
 * window leaves them alone. Preparing is a help and never a condition: a
 * preparation that fails leaves a plain, usable worktree.
 */
class WorktreePreparation {
  private handler: PrepareWorktree | undefined;
  private readonly inUse = new Set<string>();

  use(handler: PrepareWorktree): () => void {
    this.handler = handler;
    return () => {
      if (this.handler === handler) this.handler = undefined;
    };
  }

  async created(created: CreatedWorktree, signal: AbortSignal): Promise<void> {
    this.inUse.add(created.path);
    try {
      await this.handler?.(created, signal);
    } catch {
      // The handler tells the user itself; the worktree works without its help.
    }
  }

  /** The work in it has ended; it may now be cleaned up if nothing in it would be lost. */
  finished(worktreePath: string): void {
    for (const known of this.inUse) if (samePath(known, worktreePath)) this.inUse.delete(known);
  }

  paths(): readonly string[] {
    return [...this.inUse];
  }
}

export const worktreePreparation = new WorktreePreparation();
