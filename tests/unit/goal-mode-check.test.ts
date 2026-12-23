import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { structuredCommandToolDefinition } from '../../src/infrastructure/structured-command-tool-executor';
import { runGoalCheck } from '../../src/services/goal-mode-check';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const command = { executable: 'npm', arguments: ['test'] };

function harness(
  options: {
    decision?: 'allow' | 'deny';
    output?: Record<string, unknown>;
    hookBlocks?: boolean;
    noFolder?: boolean;
  } = {},
) {
  const { decision = 'allow', hookBlocks = false, output = { exitCode: 0 } } = options;
  const evaluate = vi.fn(async (_invocation: ToolInvocation, _signal?: AbortSignal) => ({
    decision,
    code: 'TEST_DECISION',
    message: 'Decided by the test.',
  }));
  const execute = vi.fn(async (_invocation: ToolInvocation) => ({ structured: output }));
  const host = {
    studio: {
      epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
      hooks: { run: async () => ({ blocked: hookBlocks, reason: '' }) },
      policy: { evaluate },
      router: { definitions: () => [structuredCommandToolDefinition], execute },
    },
    workspaceScope: {
      snapshot: () => ({
        folders: [],
        ...(options.noFolder === true ? {} : { selectedFolderKey: 'folder-key' }),
      }),
    },
  };
  const run = (signal = new AbortController().signal) =>
    runGoalCheck(host as never, command, signal);
  return { evaluate, execute, run };
}

describe('runGoalCheck', () => {
  it('asks the policy about the exact command before it runs', async () => {
    const { evaluate, execute, run } = harness();

    expect(await run()).toEqual({ kind: 'passed' });

    expect(evaluate.mock.calls[0]?.[0]).toMatchObject({
      toolName: 'workspace.command',
      operation: 'run',
      arguments: { executable: 'npm', arguments: ['test'], cwdRootKey: 'folder-key', cwd: '.' },
    });
    expect(evaluate.mock.invocationCallOrder[0]).toBeLessThan(
      execute.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('does not run a command the policy or the user refused', async () => {
    const { execute, run } = harness({ decision: 'deny' });

    expect(await run()).toEqual({ kind: 'refused' });
    expect(execute).not.toHaveBeenCalled();
  });

  it("obeys the user's own before-tool hook", async () => {
    const { execute, run } = harness({ hookBlocks: true });

    expect(await run()).toEqual({ kind: 'refused' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('reports a failing command with the end of its output', async () => {
    const stdout = 'line of output\n'.repeat(400);
    const result = await harness({ output: { exitCode: 2, stdout, stderr: 'boom' } }).run();

    const detail = result.kind === 'failed' ? result.detail : '';
    expect(detail.startsWith('Exit code 2.')).toBe(true);
    expect(detail.endsWith('boom')).toBe(true);
    expect(detail.length).toBeLessThan(3_100);
  });

  it.each([{ exitCode: null }, {}, { exitCode: '0' }])(
    'never takes %j for a pass',
    async (output) => {
      expect(await harness({ output }).run()).toMatchObject({ kind: 'failed' });
    },
  );

  it('refuses when no folder is open', async () => {
    const { evaluate, run } = harness({ noFolder: true });

    expect(await run()).toEqual({ kind: 'refused' });
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('does nothing once the goal was stopped', async () => {
    const { evaluate, run } = harness();

    await expect(run(AbortSignal.abort())).rejects.toThrow();
    expect(evaluate).not.toHaveBeenCalled();
  });
});
