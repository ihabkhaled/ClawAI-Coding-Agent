import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { env } from 'node:process';

import { neutralizeExternalToolResult } from '../core/external-text';
import { inheritedEnvironment } from '../core/inherited-environment';
import { containedPath } from '../core/workspace-containment';
import { prepareGitSpawn } from '../infrastructure/hardened-git';

import { createCommandTool } from './command-tool';
import { runFileTool } from './file-tools';
import { executeGitTool, isGitToolOperation } from './git-tools';
import { guardPrivateCall } from './private-files-call';
import { guardToolResult } from './tool-result-guard';
import { runExtraTool } from './workspace-tool-extras';
import {
  AGENT_GIT_LOG_MAX,
  AGENT_TOOL_OUTPUT_CEILING,
  AGENT_TOOL_TIMEOUT_MS,
} from './workspace-toolkit.constants';
import { assertScopedCall } from './write-scope';
import { captureWriteGuard, enforceGuard } from './write-scope-guard';
import { pushLanding } from './write-scope-guard-upstream';

import type { ToolLimits } from '../headless/headless-main.types';
import type { AgentToolCall } from './agent-sdk.types';
import type { CommandTool } from './command-tool.types';
import type { NotesTool } from './notes-tool.types';
import type { WorkspaceToolExtras } from './workspace-tool-extras.types';

/**
 * Runs one workspace tool call on this machine, inside `limits.workspace`.
 *
 * Authorization has already happened by the time this runs; what is enforced
 * here is containment. Every path resolves inside the workspace, every command
 * is on the allowlist and gets a built environment, and git is read-only.
 */
export function executeWorkspaceTool(
  call: AgentToolCall,
  limits: ToolLimits,
  signal?: AbortSignal,
  commands: CommandTool = createCommandTool(),
  notes?: NotesTool,
  extras: WorkspaceToolExtras = {},
): unknown {
  // A private file is refused before anything runs, and left out of what a search or list found.
  const hidePrivate = guardPrivateCall(call, limits);
  const result = hidePrivate(dispatchWorkspaceTool(call, limits, signal, commands, notes, extras));
  const guard = (value: unknown): unknown =>
    guardToolResult(neutralizeExternalToolResult(call.toolName, value));
  return result instanceof Promise ? result.then(guard) : guard(result);
}

function dispatchWorkspaceTool(
  call: AgentToolCall,
  limits: ToolLimits,
  signal: AbortSignal | undefined,
  commands: CommandTool,
  notes: NotesTool | undefined,
  extras: WorkspaceToolExtras,
): unknown {
  const args = call.arguments;
  if (limits.writeScope !== undefined) assertScopedCall(call, limits.workspace, limits.writeScope);
  if (call.toolName === 'workspace.notes' && notes !== undefined) {
    return notes.execute(call.operation, args);
  }
  const extra = runExtraTool(call, limits, signal, extras);
  if (extra !== undefined) return extra.value;
  if (call.toolName === 'workspace.command') {
    return commands.execute(call.operation, args, limits, signal);
  }
  if (call.toolName === 'workspace.git') {
    return guardedGit(call.operation, args, limits, signal);
  }
  if (call.toolName === 'workspace.file')
    return runFileTool(
      call.operation,
      args,
      limits.workspace,
      signal,
      extras.documents,
      limits.toolLimits,
    );
  throw new Error(`Unsupported tool ${call.toolName}`);
}

export { requirePath } from './file-tools';

/** Git, with .git hooks/config checked before and after when a write scope is set. */
function guardedGit(
  operation: string,
  args: Readonly<Record<string, unknown>>,
  limits: ToolLimits,
  signal: AbortSignal | undefined,
): unknown {
  const scope = limits.writeScope;
  if (scope === undefined) return runGitTool(operation, args, limits, signal);
  const guard = captureWriteGuard(limits.workspace);
  const result = runGitTool(operation, args, limits, signal);
  if (!(result instanceof Promise)) {
    enforceGuard(guard, scope, 'workspace.git');
    return result;
  }
  return result.then((value: unknown) => {
    const landing = operation === 'push' ? pushLanding(value) : undefined;
    enforceGuard(guard, scope, 'workspace.git', landing);
    return value;
  });
}

/**
 * Git with the argument list fixed per operation: status, diff and log here,
 * everything else in `git-tools`. Whether a write may run was decided by
 * `authorize`; a run without the `git-write` grant never gets this far.
 */
function runGitTool(
  operation: string,
  args: Readonly<Record<string, unknown>>,
  limits: ToolLimits,
  signal: AbortSignal | undefined,
): unknown {
  const { workspace, commandsConfined } = limits;
  if (isGitToolOperation(operation)) {
    return executeGitTool(operation, args, workspace, signal, commandsConfined);
  }
  return spawnBounded('git', gitArguments(operation, args, workspace), workspace);
}

export function gitArguments(
  operation: string,
  args: Readonly<Record<string, unknown>>,
  workspace: string,
): string[] {
  if (operation === 'status') return ['status', '--porcelain=v1', '--branch'];
  if (operation === 'log') {
    const requested = typeof args.maxCount === 'number' ? Math.trunc(args.maxCount) : 20;
    const count = Math.min(Math.max(requested, 1), AGENT_GIT_LOG_MAX);
    return ['log', '--oneline', '--no-color', '-n', String(count)];
  }
  if (operation === 'diff') {
    const base = ['diff', '--no-color', ...(args.staged === true ? ['--cached'] : [])];
    if (typeof args.path !== 'string' || args.path.length === 0) return base;
    // Contained first, then made relative again: the check is on the resolved
    // path, and `--` keeps a name that starts with a dash from reading as a flag.
    const relative = path.relative(workspace, containedPath(workspace, args.path));
    return [...base, '--', relative.length === 0 ? '.' : relative];
  }
  throw new Error(`workspace.git ${operation} is not available; only status, diff and log are.`);
}

function spawnBounded(executable: string, argumentList: string[], cwd: string): unknown {
  const prepared = prepareGitSpawn(executable, argumentList, cwd, inheritedEnvironment(env));
  const finished = spawnSync(executable, prepared.arguments, {
    cwd,
    encoding: 'utf8',
    timeout: AGENT_TOOL_TIMEOUT_MS,
    shell: false,
    env: prepared.environment,
  });
  return {
    exitCode: finished.status ?? -1,
    stdout: captured(finished.stdout).slice(0, AGENT_TOOL_OUTPUT_CEILING),
    stderr: captured(finished.stderr).slice(0, AGENT_TOOL_OUTPUT_CEILING),
  };
}

/**
 * A captured stream, read as what actually arrives. The declarations promise a
 * string; a spawn that failed or timed out delivers null.
 */
function captured(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
