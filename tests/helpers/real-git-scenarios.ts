import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { runGit, writeAt } from './worktree-repository';

export { runGit, writeAt };

export interface ScenarioRepository {
  readonly root: string;
  /** Merges `branch` into the current one; the conflict it leaves is real, written by git. */
  mergeAllowingConflict(branch: string): Promise<void>;
  commitAll(message: string): Promise<void>;
  read(relative: string): Promise<string>;
  dispose(): Promise<void>;
}

/** A real repository on `main`, in a realpath-ed temp folder, with local identity and no CRLF rewriting. */
export async function scenarioRepository(
  files: Readonly<Record<string, string>>,
): Promise<ScenarioRepository> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'clawai-scenario-')));
  await runGit(root, ['init', '--initial-branch=main']);
  await runGit(root, ['config', 'user.email', 'clawai-test@example.invalid']);
  await runGit(root, ['config', 'user.name', 'ClawAI Test']);
  await runGit(root, ['config', 'core.autocrlf', 'false']);
  await runGit(root, ['config', 'commit.gpgsign', 'false']);
  for (const [relative, text] of Object.entries(files)) await writeAt(root, relative, text);
  await runGit(root, ['add', '.']);
  await runGit(root, ['commit', '-m', 'base']);
  const commitAll = async (message: string): Promise<void> => {
    await runGit(root, ['add', '-A']);
    await runGit(root, ['commit', '-m', message]);
  };
  return {
    root,
    commitAll,
    read: (relative) => readFile(path.join(root, relative), 'utf8'),
    mergeAllowingConflict: async (branch) => {
      try {
        await runGit(root, ['merge', '--no-edit', branch]);
      } catch {
        // A conflicted merge exits 1 on purpose; the caller checks the files.
      }
    },
    dispose: () => rm(root, { force: true, recursive: true, maxRetries: 3 }),
  };
}

/** The same listing the product uses: `git diff --name-only --diff-filter=U`. */
export async function conflictedPaths(root: string): Promise<string[]> {
  const out = await runGit(root, ['diff', '--name-only', '--diff-filter=U']);
  return out.split(/\r?\n/u).filter((line) => line.length > 0);
}
