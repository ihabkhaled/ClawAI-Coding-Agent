import { runtimeToolInputSchemas } from '../core/runtime/runtime-tool-input-schemas';
import { withoutPrivatePatches } from '../sdk/private-git-output';

import type { GitReceipt } from '../core/git-operation';
import type { PrivateFileGuard } from '../core/private-files.types';
import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { GitToolPort } from './git-tool-executor.types';

export const gitToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: 'workspace.git',
  version: '2.0.0',
  description: 'Inspect and mutate Git repositories through exact structured operations.',
  operations: [
    'status',
    'diff',
    'log',
    'blame',
    'branches',
    'tags',
    'remotes',
    'worktrees',
    'conflicts',
    'submodules',
    'topology',
    'pr-readiness',
    'create-branch',
    'create-worktree',
    'remove-worktree',
    'stage',
    'unstage',
    'commit',
    'stash',
    'merge',
    'rebase',
    'cherry-pick',
    'revert',
    'fetch',
    'pull',
    'push',
    'tag',
  ],
  riskClasses: ['inspect', 'git-mutate', 'network', 'publish', 'destructive'],
  targetIds: ['target:workspace'],
  inputSchema: runtimeToolInputSchemas.git,
};

export class GitToolExecutor implements RuntimeToolExecutorPort {
  /** `privateGuard` says which files the user keeps private; none means no list is applied. */
  constructor(
    private readonly git: GitToolPort,
    private readonly privateGuard?: () => PrivateFileGuard | undefined,
  ) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== gitToolDefinition.name) throw new Error('Unknown Git tool');
    const guard = this.privateGuard?.();
    if (guard !== undefined) assertNamedPathsAllowed(invocation.arguments, guard);
    const receipt = await this.git.execute(
      { ...invocation.arguments, operation: invocation.operation },
      signal,
    );
    return { structured: { receipt: withoutPrivateOutput(receipt, guard) } };
  }
}

/** A path the call names must not be private; the paths of a list are checked one by one. */
function assertNamedPathsAllowed(
  args: Readonly<Record<string, unknown>>,
  guard: PrivateFileGuard,
): void {
  const named = [args.path, ...(Array.isArray(args.paths) ? (args.paths as unknown[]) : [])];
  for (const entry of named) if (typeof entry === 'string') guard.assertAllowed(entry);
}

/** A diff answer without the patches of private files; the file names of a `--stat` may stay. */
function withoutPrivateOutput(
  receipt: GitReceipt,
  guard: PrivateFileGuard | undefined,
): GitReceipt {
  if (guard === undefined || receipt.operation !== 'diff') return receipt;
  return { ...receipt, output: withoutPrivatePatches(receipt.output, guard) };
}
