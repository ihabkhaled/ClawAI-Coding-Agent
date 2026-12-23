import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { isReadOnlyCall, readOnlyToolDefinitions } from '../../src/core/runtime/runtime-read-only';
import { readOnlyToolPolicy } from '../../src/services/read-only-tool-policy';
import { RuntimeToolDispatcher } from '../../src/services/runtime-tool-dispatcher';
import { vscodeRuntimeExecutionDependencies } from '../../src/services/vscode-runtime-execution';

import type { ToolDefinition, ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function definition(name: string, operations: string[]): ToolDefinition {
  return {
    schemaVersion: '2.0',
    name,
    version: '2.0.0',
    description: 'A tool.',
    operations,
    riskClasses: ['inspect'],
    targetIds: ['target:workspace'],
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  };
}

function invocation(toolName: string, operation: string): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:read-only-1',
    runId: 'runtime:read-only-1',
    turnId: 'turn:read-only-1',
    toolName,
    toolVersion: '2.0.0',
    operation,
    arguments: {},
    targetId: 'target:workspace',
    epochs,
    idempotencyKey: 'idempotency:read-only-1',
    requestedAt: '2026-12-23T08:00:00.000Z',
  };
}

const files = definition('workspace.files', ['list', 'read', 'create', 'update', 'delete']);
const command = definition('workspace.command', ['run']);
const web = definition('workspace.web', ['fetch', 'search']);
const git = definition('workspace.git', ['status', 'diff', 'commit', 'push', 'fetch']);

describe('the catalog of a read-only run', () => {
  it('keeps local reads and drops every write, command and network tool', () => {
    expect(
      readOnlyToolDefinitions([files, command, web, git]).map(({ name, operations }) => [
        name,
        operations,
      ]),
    ).toEqual([
      ['workspace.files', ['list', 'read']],
      ['workspace.git', ['status', 'diff']],
    ]);
  });

  it('refuses a tool or an operation nobody classified', () => {
    expect(isReadOnlyCall('workspace.brand-new', 'read')).toBe(false);
    expect(isReadOnlyCall('workspace.files', 'read-and-erase')).toBe(false);
    expect(isReadOnlyCall('runtime.agents', 'run')).toBe(false);
  });
});

describe('the policy of a read-only run', () => {
  const allowEverything = () => ({
    evaluate: vi.fn(async () => ({ decision: 'allow' as const, code: 'MODE', message: 'ok' })),
  });

  it.each([
    ['workspace.files', 'update'],
    ['workspace.files', 'delete'],
    ['workspace.command', 'run'],
    ['workspace.git', 'push'],
    ['workspace.web', 'fetch'],
    ['runtime.agents', 'run'],
  ])('refuses %s %s without asking the real policy', async (toolName, operation) => {
    const real = allowEverything();
    await expect(
      readOnlyToolPolicy(real).evaluate(invocation(toolName, operation)),
    ).resolves.toMatchObject({ decision: 'deny', code: 'RUN_READ_ONLY' });
    expect(real.evaluate).not.toHaveBeenCalled();
  });

  it('still lets the real policy refuse a read', async () => {
    const real = {
      evaluate: vi.fn(async () => ({ decision: 'deny' as const, code: 'RULE', message: 'no' })),
    };
    await expect(
      readOnlyToolPolicy(real).evaluate(invocation('workspace.files', 'read')),
    ).resolves.toMatchObject({ decision: 'deny', code: 'RULE' });
  });

  it('never reaches the executor, even if a write were in the catalog', async () => {
    const execute = vi.fn(async () => ({ modelText: 'written' }));
    const call = invocation('workspace.files', 'update');
    const dispatcher = new RuntimeToolDispatcher({
      runId: call.runId,
      turnId: call.turnId,
      epochs,
      definitions: [files],
      budget: {
        maxModelTurns: 2,
        maxToolCalls: 2,
        maxToolRounds: 2,
        maxRepairAttempts: 1,
        maxRuntimeMs: 10_000,
        maxOutputBytes: 4_096,
        maxToolResultBytes: 2_048,
      },
      startedAtMs: 1_000,
      currentEpochs: () => epochs,
      policy: readOnlyToolPolicy(allowEverything()),
      executor: { execute },
      now: () => 1_001,
      receiptId: () => 'receipt:read-only-1',
    });

    const result = await dispatcher.dispatch(call, { action: 'final' });

    expect(result).toMatchObject({ status: 'denied', error: { code: 'RUN_READ_ONLY' } });
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('a studio run marked read-only', () => {
  const real = {
    evaluate: vi.fn(async () => ({ decision: 'allow' as const, code: 'MODE', message: 'ok' })),
  };
  const host = {
    epochs,
    router: { definitions: () => [files, command] },
    externalOutputs: { snapshot: () => [] },
    policy: real,
    workspaceScope: { selectedFolderPath: () => undefined },
  };
  const run = (readOnly?: boolean) =>
    vscodeRuntimeExecutionDependencies(
      host as never,
      {
        prompt: 'What does this do?',
        threadId: 'thread:read-only',
        requestId: 'request:read-only',
        signal: new AbortController().signal,
        onEvent: () => undefined,
        ...(readOnly === undefined ? {} : { readOnly }),
      },
      { targets: [{ capabilities: ['workspace.files', 'workspace.command'] }] } as never,
    );

  it('gets the narrow catalog and the narrow policy', async () => {
    const dependencies = run(true);
    expect(dependencies.definitions?.map(({ name }) => name)).toEqual(['workspace.files']);
    expect(dependencies.definitions?.[0]?.operations).toEqual(['list', 'read']);
    await expect(
      dependencies.policy.evaluate(invocation('workspace.files', 'create')),
    ).resolves.toMatchObject({ decision: 'deny' });
  });

  it('leaves an ordinary agent run exactly as it was', () => {
    const dependencies = run();
    expect(dependencies.definitions?.map(({ name }) => name)).toEqual([
      'workspace.files',
      'workspace.command',
    ]);
    expect(dependencies.policy).toBe(real);
  });
});
