import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';
import { promisify } from 'node:util';

const execute = promisify(execFile);

/** Real git in a throwaway folder. A `GIT_DIR` left by a hook must never point it at a real repository. */
export async function runGit(cwd: string, arguments_: readonly string[]): Promise<string> {
  const clean = Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const { stdout } = await execute('git', [...arguments_], { cwd, env: clean, windowsHide: true });
  return stdout;
}

export async function writeAt(root: string, relative: string, content: string): Promise<void> {
  const target = path.join(root, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

export interface WorktreeRepository {
  /** Holds everything below; also a place for files that must survive. */
  readonly base: string;
  readonly repository: string;
  /** The folder standing in for the extension's own worktree storage. */
  readonly storage: string;
  addWorktree(name: string, folder?: string): Promise<string>;
  dispose(): Promise<void>;
}

/** A repository with one commit that ignores `cache/`, `node_modules/`, `*.local` and `.env`. */
export async function worktreeRepository(): Promise<WorktreeRepository> {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), 'clawai-worktree-')));
  const repository = path.join(base, 'repository');
  const storage = path.join(base, 'agent-worktrees');
  await mkdir(repository);
  await mkdir(storage);
  await runGit(repository, ['init', '--initial-branch=main']);
  await runGit(repository, ['config', 'user.email', 'clawai-test@example.invalid']);
  await runGit(repository, ['config', 'user.name', 'ClawAI Test']);
  await runGit(repository, ['config', 'core.autocrlf', 'false']);
  await writeAt(repository, '.gitignore', 'cache/\nnode_modules/\n*.local\n.env\n');
  await writeAt(repository, 'code.ts', 'one\n');
  await runGit(repository, ['add', '.']);
  await runGit(repository, ['commit', '-m', 'base']);
  return {
    base,
    repository,
    storage,
    addWorktree: async (name, folder = storage) => {
      const target = path.join(folder, name);
      await runGit(repository, ['worktree', 'add', '-b', `clawai/${name}`, target, 'HEAD']);
      return target;
    },
    dispose: () => rm(base, { force: true, recursive: true, maxRetries: 3 }),
  };
}
