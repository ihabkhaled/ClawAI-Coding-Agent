import { realpath } from 'node:fs/promises';
import path from 'node:path';

import { isPathInside } from '../core/path-inside';
import { hasOwnChanges, parseWorktreeList } from '../core/worktree-setup';
import { SESSION_WORKTREE_FOLDER } from '../core/worktree-setup.constants';
import { worktreeGit } from '../infrastructure/worktree-git';
import {
  pathExists,
  samePath,
  scanWorktree,
  unlinkWorktreeLinks,
} from '../infrastructure/worktree-links';

import type {
  AgentWorktree,
  ListedWorktree,
  WorktreeBlocker,
  WorktreeRemoval,
} from '../core/worktree-setup.types';

interface AgentWorktreePlaces {
  /** The workspace folder; its repository's worktrees are listed. */
  readonly folder: string;
  /** The extension's own storage folder for sub-agent worktrees. */
  readonly subAgentRoot: string;
  /** Worktrees being worked in, and folders open in this window. */
  readonly inUse: () => readonly string[];
  readonly onUnreadable: (error: unknown) => void;
}

/** Asked for in full, whatever the repository's own configuration would leave out. */
const STATUS_ARGUMENTS = [
  'status',
  '--porcelain=v2',
  '-z',
  '--untracked-files=all',
  '--ignore-submodules=none',
];

/**
 * Lists the worktrees the agent made for one repository and removes finished ones.
 *
 * Only a direct child of one of the two folders the agent uses is ever listed,
 * so a worktree the user made is never offered. Every check fails closed: a
 * worktree that cannot be read stays. The branch always stays too.
 */
export class AgentWorktreeService {
  constructor(private readonly places: AgentWorktreePlaces) {}

  async list(signal?: AbortSignal): Promise<readonly AgentWorktree[]> {
    const found: AgentWorktree[] = [];
    for (const { entry, real } of await this.agentEntries(signal)) {
      const blocker = await this.blocker(entry, real, signal);
      found.push({
        path: real,
        ...(entry.branch === undefined ? {} : { branch: entry.branch }),
        ...(blocker === undefined ? {} : { blocker }),
      });
    }
    return found;
  }

  /** Checks everything again, unlinks what is linked, and only then lets git delete the folder. */
  async remove(worktreePath: string, signal?: AbortSignal): Promise<WorktreeRemoval> {
    const target = (await this.agentEntries(signal)).find(({ real }) =>
      samePath(real, worktreePath),
    );
    if (target === undefined) return { removed: false, blocker: 'unreadable' };
    const { entry, real } = target;
    const blocker = await this.blocker(entry, real, signal);
    if (blocker !== undefined) return { removed: false, blocker };
    const links = await unlinkWorktreeLinks(real);
    // Looked at once more: the person may have taken minutes, and an agent may have started.
    if (hasOwnChanges(await worktreeGit(real, STATUS_ARGUMENTS, gitOptions(signal)), links))
      return { removed: false, blocker: 'uncommitted' };
    // Forced because an unlinked tracked link counts as a change; the checks above are the guard.
    await worktreeGit(
      this.places.folder,
      ['worktree', 'remove', '--force', real],
      gitOptions(signal),
    );
    return { removed: true, unlinked: links.length };
  }

  private async agentEntries(
    signal?: AbortSignal,
  ): Promise<readonly { readonly entry: ListedWorktree; readonly real: string }[]> {
    const output = await worktreeGit(
      this.places.folder,
      ['worktree', 'list', '--porcelain'],
      gitOptions(signal),
    );
    const roots = await this.agentRoots();
    const found: { entry: ListedWorktree; real: string }[] = [];
    // The first entry is always the main checkout.
    for (const entry of parseWorktreeList(output).slice(1)) {
      const listed = path.resolve(entry.path);
      if (!(await pathExists(listed))) continue;
      const real = await realpath(listed);
      if (roots.some((root) => samePath(path.dirname(real), root))) found.push({ entry, real });
    }
    return found;
  }

  /** The agent's two folders, each only when it is where it should be and not a link elsewhere. */
  private async agentRoots(): Promise<readonly string[]> {
    const roots: string[] = [];
    if (await pathExists(this.places.subAgentRoot))
      roots.push(await realpath(this.places.subAgentRoot));
    const session = path.join(await realpath(this.places.folder), ...SESSION_WORKTREE_FOLDER);
    if ((await pathExists(session)) && samePath(await realpath(session), session))
      roots.push(session);
    return roots;
  }

  private async blocker(
    entry: ListedWorktree,
    real: string,
    signal?: AbortSignal,
  ): Promise<WorktreeBlocker | undefined> {
    try {
      if (await this.isInUse(real)) return 'in-use';
      if (entry.locked) return 'locked';
      const tree = await scanWorktree(real);
      if (!(await this.answersForItself(real, tree.admin, signal))) return 'unreadable';
      if (tree.nestedRepository) return 'nested-repository';
      const status = await worktreeGit(real, STATUS_ARGUMENTS, gitOptions(signal));
      if (hasOwnChanges(status, tree.links)) return 'uncommitted';
      return (await this.hasOwnCommits(entry, real, signal)) ? 'unpushed' : undefined;
    } catch (error) {
      signal?.throwIfAborted();
      this.places.onUnreadable(error);
      return 'unreadable';
    }
  }

  private async isInUse(real: string): Promise<boolean> {
    for (const used of this.places.inUse()) {
      if (!(await pathExists(used))) continue;
      if (isPathInside(real, await realpath(used))) return true;
    }
    return false;
  }

  /** Whether git, asked inside the worktree, answers about it and about this repository. */
  private async answersForItself(
    real: string,
    admin: string,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const top = await worktreeGit(real, ['rev-parse', '--show-toplevel'], gitOptions(signal));
    const common = await worktreeGit(
      this.places.folder,
      ['rev-parse', '--git-common-dir'],
      gitOptions(signal),
    );
    const repository = await realpath(path.resolve(this.places.folder, common.trim()));
    return (
      samePath(await realpath(path.resolve(top.trim())), real) &&
      samePath(await realpath(path.dirname(path.dirname(admin))), repository)
    );
  }

  /** Whether a commit here is on no remote branch and on no other local branch. */
  private async hasOwnCommits(
    entry: ListedWorktree,
    real: string,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const output = await worktreeGit(
      real,
      [
        'rev-list',
        '--max-count=1',
        'HEAD',
        '--not',
        ...(entry.branch === undefined ? [] : [`--exclude=${entry.branch}`]),
        '--branches',
        '--remotes',
      ],
      gitOptions(signal),
    );
    return output.trim() !== '';
  }
}

function gitOptions(signal: AbortSignal | undefined): { readonly signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}
