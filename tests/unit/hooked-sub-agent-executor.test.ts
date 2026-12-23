import { describe, expect, it, vi } from 'vitest';

import { HookedSubAgentExecutor } from '../../src/services/hooked-sub-agent-executor';

import type { HookDecision } from '../../src/core/lifecycle-hook.types';
import type { SubAgentOutcome, SubAgentTask } from '../../src/core/multi-agent-dag';

const task = { taskId: 'reviewer' } as unknown as SubAgentTask;
const succeeded: SubAgentOutcome = {
  taskId: 'reviewer',
  status: 'succeeded',
  changedPaths: [],
  tokens: 5,
  toolCalls: 1,
  artifacts: [],
  findings: [],
};

function harness(
  decision: HookDecision,
  execute: () => Promise<SubAgentOutcome> = async () => succeeded,
) {
  const emit = vi.fn(async () => decision);
  const inner = { execute: vi.fn(execute) };
  return { emit, inner, subject: new HookedSubAgentExecutor(inner, { emit }) };
}

const passed: HookDecision = { blocked: false, reason: 'passed' };

describe('HookedSubAgentExecutor', () => {
  it('announces the start and the end around the sub-agent', async () => {
    const { subject, emit } = harness(passed);
    const { signal } = new AbortController();

    await expect(subject.execute(task, () => [], signal)).resolves.toBe(succeeded);

    expect(emit).toHaveBeenNthCalledWith(
      1,
      { event: 'sub-agent-start', subAgentId: 'reviewer' },
      signal,
    );
    expect(emit).toHaveBeenNthCalledWith(2, {
      event: 'sub-agent-end',
      subAgentId: 'reviewer',
      outcome: 'succeeded',
    });
  });

  it('starts nothing when the hook refuses', async () => {
    const { subject, emit, inner } = harness({ blocked: true, reason: 'refused' });

    const outcome = await subject.execute(task, () => [], new AbortController().signal);

    expect(outcome).toMatchObject({ taskId: 'reviewer', status: 'blocked', tokens: 0 });
    expect(inner.execute).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('starts nothing when the hooks cannot be read', async () => {
    const { subject, emit, inner } = harness(passed);
    emit.mockRejectedValueOnce(new Error('settings unavailable'));

    await expect(subject.execute(task, () => [], new AbortController().signal)).rejects.toThrow(
      'settings unavailable',
    );
    expect(inner.execute).not.toHaveBeenCalled();
  });

  it('reports a cancel during the hook as a cancel, not a refusal', async () => {
    const { subject, inner } = harness({ blocked: true, reason: 'crashed' });

    await expect(
      subject.execute(task, () => [], AbortSignal.abort(new Error('stopped'))),
    ).rejects.toThrow('stopped');
    expect(inner.execute).not.toHaveBeenCalled();
  });

  it('announces a failed end and keeps the original error when the end hook fails too', async () => {
    const { subject, emit } = harness(passed, async () => {
      throw new Error('provider down');
    });
    emit.mockResolvedValueOnce(passed).mockRejectedValueOnce(new Error('hook down'));

    await expect(subject.execute(task, () => [], new AbortController().signal)).rejects.toThrow(
      'provider down',
    );
    expect(emit).toHaveBeenLastCalledWith({
      event: 'sub-agent-end',
      subAgentId: 'reviewer',
      outcome: 'failed',
    });
  });
});
