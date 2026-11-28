import { describe, expect, it, vi } from 'vitest';

import { safeRuntimeFixtureDefinition } from '../../src/infrastructure/safe-runtime-fixture-executor';
import { RuntimeRunService } from '../../src/services/runtime-run-service';
import {
  invocationFor,
  journaledInvocation,
  resumeBudget,
  resumeEpochs,
  RUN_ID,
  THREAD_ID,
  unusedBudget,
} from '../helpers/runtime-resume-harness';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { LifecycleHookPort } from '../../src/services/lifecycle-hook.types';

const hash = `sha256:${'1'.repeat(64)}`;
const start = {
  budget: resumeBudget,
  definitions: [safeRuntimeFixtureDefinition],
  epochs: resumeEpochs,
  runId: RUN_ID,
  turnId: 'turn:first-0001',
  threadId: THREAD_ID,
  clientRequestId: 'request:resumed-0001',
  idempotencyKey: 'request:resumed-0001',
  prompt: 'Finish the task.',
  manifestHash: hash,
  toolCatalogHash: hash,
  provider: 'AUTO',
  model: 'AUTO',
};

function recovered(
  lastEventSequence: number,
  options: {
    readonly hooks?: LifecycleHookPort;
    readonly invocations?: DurableRunJournal['invocations'];
  } = {},
) {
  const published: RuntimeEvent[] = [];
  const cancel = vi.fn(async () => undefined);
  const execute = vi.fn(async () => ({ structured: { files: 1 } }));
  const service = new RuntimeRunService({
    clock: { now: () => 2_000 },
    currentEpochs: () => resumeEpochs,
    eventSink: { publishBatch: (batch) => published.push(...batch) },
    executor: { execute },
    policy: {
      evaluate: async () => ({ code: 'ALLOW', decision: 'allow', message: 'Allowed.' }),
    },
    ...(options.hooks === undefined ? {} : { hooks: options.hooks }),
    receiptId: () => 'receipt:resumed-0001',
    transport: { cancel, start: vi.fn(), submitResult: async () => undefined },
  });
  service.recover(start, {
    budget: { budget: resumeBudget, startedAtMs: 1_000, usage: unusedBudget },
    lastEventSequence,
    ...(options.invocations === undefined ? {} : { invocations: options.invocations }),
  });
  return { service, published, cancel, execute };
}

function dispatch(service: RuntimeRunService, name: string) {
  service.beginModelTurn(false, `turn:tool-${name}`);
  return service.dispatch(invocationFor(name), {
    action: 'continue',
    nextTurnId: `turn:tool-${name}-next`,
  });
}

describe('RuntimeRunService.recover', () => {
  it.each([-1, 0, 8])('opens a turn and dispatches a tool from cursor %i', async (cursor) => {
    const { service, published, execute } = recovered(cursor);

    expect(published).toEqual([]);
    await expect(dispatch(service, 'after')).resolves.toMatchObject({ status: 'succeeded' });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(published.map((candidate) => candidate.type)).toEqual([
      'model.turn.started',
      'run.budget.updated',
      'tool.requested',
      'tool.started',
      'run.budget.updated',
      'run.budget.updated',
      'tool.completed',
    ]);
    const first = Math.max(cursor, 0) + 1;
    expect(published.map((candidate) => candidate.sequence)).toEqual(
      published.map((_candidate, index) => first + index),
    );
  });

  it.each([
    ['stale epochs', { epochs: { ...resumeEpochs, workspace: 99 } }, {}, /epochs are stale/u],
    ['another budget', { budget: { ...resumeBudget, maxToolCalls: 1 } }, {}, /budget/u],
    ['a cursor below -1', {}, { lastEventSequence: -2 }, /sequence is invalid/u],
    ['a fractional cursor', {}, { lastEventSequence: 1.5 }, /sequence is invalid/u],
  ])('still refuses %s, and stays idle', (_label, startChange, recoveryChange, reason) => {
    const { service } = recovered(8);
    const other = new RuntimeRunService({
      clock: { now: () => 2_000 },
      currentEpochs: () => resumeEpochs,
      eventSink: { publishBatch: () => undefined },
      executor: { execute: vi.fn() },
      policy: { evaluate: vi.fn() },
      receiptId: () => 'receipt:resumed-0002',
      transport: { cancel: vi.fn(), start: vi.fn(), submitResult: vi.fn() },
    });

    expect(() => {
      other.recover(
        { ...start, ...startChange },
        {
          budget: { budget: resumeBudget, startedAtMs: 1_000, usage: unusedBudget },
          lastEventSequence: 8,
          ...recoveryChange,
        },
      );
    }).toThrow(reason);
    expect(other.hasActiveRun()).toBe(false);
    expect(service.hasActiveRun()).toBe(true);
  });

  it('cancels, and tells the backend', async () => {
    const { service, published, cancel } = recovered(8);

    await service.cancel();

    expect(cancel).toHaveBeenCalledWith(RUN_ID);
    expect(published.map((candidate) => candidate.type)).toEqual(['run.cancelled']);
    expect(service.snapshot.runs[RUN_ID]?.status).toBe('cancelled');
  });

  it('never runs a call the journal says was requested before the restart', async () => {
    const { service, published, execute } = recovered(8, {
      invocations: [journaledInvocation('before', 'prepared')],
    });

    await expect(dispatch(service, 'before')).rejects.toThrow(/tool\.requested/u);

    expect(execute).not.toHaveBeenCalled();
    expect(published.map((candidate) => candidate.type)).not.toContain('tool.requested');
  });

  it('still asks the user before-tool hook, and obeys a refusal', async () => {
    const run = vi.fn(async () => ({ blocked: true }));
    const { service, execute } = recovered(8, { hooks: { run } as unknown as LifecycleHookPort });

    await expect(dispatch(service, 'after')).resolves.toMatchObject({ status: 'denied' });

    expect(run).toHaveBeenCalledWith(
      'before-tool',
      safeRuntimeFixtureDefinition.name,
      expect.any(AbortSignal),
    );
    expect(execute).not.toHaveBeenCalled();
  });
});
