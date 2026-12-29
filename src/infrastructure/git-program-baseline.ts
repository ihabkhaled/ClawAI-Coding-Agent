import { isGhExecutable, isGitExecutable, gitSubcommand } from '../core/git-hardening';
import { GIT_DIRECTORY_ENTRY, GIT_PINNED_ENTRY } from '../core/git-hardening.constants';
import { GIT_CALLED_BY_HOOKS_PREFIX } from '../core/hook-references.constants';

import { gitProgramKeys, gitProgramSnapshot } from './git-program-snapshot';
import { setGitSpawnGate } from './hardened-git';

import type {
  GitBaselineStore,
  GitProgramApproval,
  GitProgramReview,
} from './git-program-baseline.types';

/**
 * What git could run in a repository before the first confined command touched
 * it. A later difference may be a confined command's work, so git on this
 * computer must not run it unasked. Removals run nothing and are not reported.
 */

const memory = new Map<string, Readonly<Record<string, string>>>();
const remembered = new Set<string>();
let store: GitBaselineStore | undefined;
let approval: GitProgramApproval = () => Promise.resolve(false);
let waived: () => boolean = () => false;

/** Keeps baselines beyond this process, and says who is asked about a change. */
export function useGitProgramBaselines(
  next: GitBaselineStore | undefined,
  ask: GitProgramApproval = () => Promise.resolve(false),
  /** While true (Bypass) nothing is asked, and nothing is recorded as trusted. */
  waive: () => boolean = () => false,
): void {
  memory.clear();
  remembered.clear();
  store = next;
  approval = ask;
  waived = waive;
}

function baseline(keys: readonly string[]): Readonly<Record<string, string>> | undefined {
  for (const key of keys) {
    const found = memory.get(key) ?? store?.get(key);
    if (found !== undefined) return found;
  }
  return undefined;
}

function keep(keys: readonly string[], entries: Readonly<Record<string, string>>): void {
  for (const key of keys) {
    memory.set(key, entries);
    store?.set(key, entries);
  }
}

/** Called before a confined command can start. The first state seen is the one kept. */
export function rememberGitPrograms(folder: string): void {
  if (remembered.has(folder)) return;
  let keys: readonly string[] = [folder];
  try {
    keys = gitProgramKeys(folder);
    if (baseline(keys) === undefined) keep(keys, gitProgramSnapshot(folder).entries);
  } catch {
    // What cannot be read cannot be trusted later: everything found then counts as new.
    keep(keys, {});
  }
  remembered.add(folder);
}

/**
 * Undefined when no confined command has run here, so nothing is in question.
 * The files that hooks start count only with `calledFiles`, when hooks are about to run.
 */
export function reviewGitPrograms(
  folder: string,
  calledFiles = false,
): GitProgramReview | undefined {
  // Nothing was ever recorded and nothing could be: ask git nothing.
  if (memory.size === 0 && store === undefined) return undefined;
  const keys = gitProgramKeys(folder);
  const before = baseline(keys);
  if (before === undefined) return undefined;
  const { entries } = gitProgramSnapshot(folder);
  const asked = (name: string): boolean =>
    calledFiles || !name.startsWith(GIT_CALLED_BY_HOOKS_PREFIX);
  return {
    changed: Object.keys(entries).filter(
      (name) =>
        asked(name) &&
        before[name] !== entries[name] &&
        // A folder that was no repository may become one: what it holds is judged by itself.
        (name !== GIT_DIRECTORY_ENTRY || before[name] !== undefined),
    ),
    accept: (names) => {
      // What was not asked about stays as it was recorded.
      const chosen = names ?? (calledFiles ? undefined : Object.keys(entries).filter(asked));
      const accepted = chosen?.map((name) => [name, entries[name] ?? ''] as const);
      keep(keys, accepted === undefined ? entries : { ...before, ...Object.fromEntries(accepted) });
    },
  };
}

/**
 * The changes a call that runs no hook of its own could still run: config that names a program or
 * moves the work tree, another git directory, and, when it sends commits away, a folder remote.
 */
function reachedWithoutHooks(
  executable: string,
  args: readonly string[],
  folder: string,
): { readonly names: string[]; readonly review?: GitProgramReview } {
  const review = waived() ? undefined : reviewGitPrograms(folder);
  if (review === undefined) return { names: [] };
  const sends = isGhExecutable(executable) || gitSubcommand(args) === 'push';
  const names = review.changed.filter(
    (name) =>
      name === GIT_DIRECTORY_ENTRY ||
      (sends && name.startsWith('remote ')) ||
      (/(?:^|: )config /u.test(name) && !GIT_PINNED_ENTRY.test(name)),
  );
  return { names, review };
}

function refusal(changed: readonly string[]): Error {
  return new Error(
    `Git was not run: hooks or settings changed and you did not allow them: ${changed.join(', ')}`,
  );
}

// Every synchronous git call passes this: it cannot ask, so it refuses.
setGitSpawnGate((executable, args, folder) => {
  const { names } = reachedWithoutHooks(executable, args, folder);
  if (names.length > 0) throw refusal(names);
});

/** Before an editor read or other hook-less call: asks, and remembers a yes for what was shown. */
export async function guardGitSpawn(
  executable: string,
  args: readonly string[],
  folder: string,
): Promise<void> {
  if (!isGitExecutable(executable) && !isGhExecutable(executable)) return;
  const { names, review } = reachedWithoutHooks(executable, args, folder);
  if (names.length === 0) return;
  if (!(await approval(names))) throw refusal(names);
  review?.accept(names);
  // Again: a command still running may have written while the question waited.
  const later = reachedWithoutHooks(executable, args, folder).names;
  if (later.length > 0) throw refusal(later);
}

/** The editor's gate before it runs a git write, hooks included. */
export async function guardGitPrograms(folder: string, calledFiles = false): Promise<void> {
  const review = waived() ? undefined : reviewGitPrograms(folder, calledFiles);
  if (review === undefined || review.changed.length === 0) return;
  if (!(await approval(review.changed))) throw refusal(review.changed);
  review.accept();
}
