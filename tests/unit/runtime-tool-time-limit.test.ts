import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runtimeToolTimeLimitMs } from '../../src/core/runtime/runtime-tool-time-limit';
import { RuntimeToolDispatcher } from '../../src/services/runtime-tool-dispatcher';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { RuntimeToolExecutorPort } from '../../src/services/runtime-tool-dispatcher';

const FIVE_MINUTES = 300_000;
const epochs = { account: 1, workspace: 2, target: 3, policy: 4 };
const definition = {
  schemaVersion: '2.0' as const,
  name: 'workspace.files',
  version: '1.0',
  description: 'Read and write workspace files.',
  operations: ['read', 'create'],
  riskClasses: ['inspect' as const],
  targetIds: ['target:primary'],
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['path'],
    properties: { path: { type: 'string' } },
  },
};

const call = (operation: string, number = 1): ToolInvocation => ({
  schemaVersion: '2.0',
  invocationId: `inv_01K2222222222222222222222${String(number)}`,
  runId: 'run_01JZZZZZZZZZZZZZZZZZZZZZZZ',
  turnId: 'turn_01JZZZZZZZZZZZZZZZZZZZZZZ',
  toolName: definition.name,
  toolVersion: definition.version,
  operation,
  arguments: { path: `src/${String(number)}.ts` },
  targetId: 'target:primary',
  epochs,
  idempotencyKey: `idem_01K2222222222222222222222${String(number)}`,
  requestedAt: '2026-11-29T08:00:00.000Z',
});

function dispatcher(
  execute: RuntimeToolExecutorPort['execute'],
  options: { maxRuntimeMs?: number; approval?: () => Promise<void> } = {},
): RuntimeToolDispatcher {
  return new RuntimeToolDispatcher({
    runId: call('read').runId,
    turnId: call('read').turnId,
    epochs,
    definitions: [definition],
    budget: {
      maxModelTurns: 10,
      maxToolCalls: 10,
      maxToolRounds: 10,
      maxRepairAttempts: 1,
      maxRuntimeMs: options.maxRuntimeMs ?? 3_600_000,
      maxOutputBytes: 65_536,
      maxToolResultBytes: 65_536,
    },
    startedAtMs: Date.now(),
    currentEpochs: () => epochs,
    policy: {
      evaluate: async () => {
        await options.approval?.();
        return { decision: 'allow', code: 'OK', message: 'ok' };
      },
    },
    executor: { execute },
    now: () => Date.now(),
    receiptId: () => 'receipt_01JZZZZZZZZZZZZZZZZZZZZZ',
  });
}

const hang = (): Promise<never> => new Promise<never>(() => undefined);
const keepGoing = { action: 'continue' as const, nextTurnId: 'turn_01K222222222222222222222' };
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('which calls have their own time limit', () => {
  it.each([
    ['workspace.files', 'read'],
    ['workspace.files', 'search'],
    ['workspace.intelligence', 'references'],
    ['knowledge.context', 'search'],
    ['workspace.scan', 'import'],
  ])('%s %s is limited to five minutes', (toolName, operation) => {
    expect(runtimeToolTimeLimitMs({ toolName, operation })).toBe(FIVE_MINUTES);
  });

  it.each([
    // A change that is abandoned could still happen afterwards.
    ['workspace.files', 'create'],
    ['workspace.files', 'delete'],
    // These wait for a person, a process or another agent on purpose.
    ['workspace.command', 'run'],
    ['process.watch', 'wait'],
    ['agent.team', 'wait'],
    ['workspace.browser', 'takeover'],
    ['runtime.monitor', 'wait'],
    ['runtime.ask', 'ask'],
    ['workspace.files', 'unheard-of'],
  ])('%s %s keeps only the run deadline', (toolName, operation) => {
    expect(runtimeToolTimeLimitMs({ toolName, operation })).toBeUndefined();
  });
});

describe('a read that never answers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fails that one call and leaves the run going', async () => {
    let aborted = false;
    const subject = dispatcher((_invocation, signal) => {
      signal?.addEventListener('abort', () => {
        aborted = true;
      });
      return hang();
    });

    const pending = subject.dispatch(call('read'), keepGoing);
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES);

    await expect(pending).resolves.toMatchObject({
      status: 'failed',
      error: { code: 'TOOL_TIME_LIMIT', retryable: true },
    });
    expect(aborted).toBe(true);
    expect(subject.snapshot.lifecycle).toBe('active');
  });

  it('does not count the time a person takes to approve', async () => {
    const subject = dispatcher(
      async () => {
        await sleep(FIVE_MINUTES - 1_000);
        return { modelText: 'read' };
      },
      { approval: () => sleep(FIVE_MINUTES * 2) },
    );

    const pending = subject.dispatch(call('read'), keepGoing);
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES * 3);

    await expect(pending).resolves.toMatchObject({ status: 'succeeded' });
  });

  it('still ends the run when the run deadline comes first', async () => {
    const subject = dispatcher(hang, { maxRuntimeMs: 60_000 });

    // Unchanged from before the limit: the spent run budget ends the run.
    const ended = expect(subject.dispatch(call('read'), keepGoing)).rejects.toMatchObject({
      code: 'RUNTIME_BUDGET_EXHAUSTED',
    });
    await vi.advanceTimersByTimeAsync(61_000);

    await ended;
  });

  it('is still cancelled by Stop', async () => {
    const stop = new AbortController();
    const subject = dispatcher(hang);

    const pending = subject.dispatch(call('read'), keepGoing, stop.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    stop.abort();
    await vi.advanceTimersByTimeAsync(0);

    await expect(pending).resolves.toMatchObject({ status: 'cancelled' });
  });

  it('does not limit a change', async () => {
    const subject = dispatcher(async () => {
      await sleep(FIVE_MINUTES * 2);
      return { modelText: 'written' };
    });

    const pending = subject.dispatch(call('create'), keepGoing);
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES * 2);

    await expect(pending).resolves.toMatchObject({ status: 'succeeded' });
  });
});
