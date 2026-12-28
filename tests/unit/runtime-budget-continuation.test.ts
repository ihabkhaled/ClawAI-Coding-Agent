import { describe, expect, it, vi } from 'vitest';

import { RuntimeBudgetExhaustedError } from '../../src/core/runtime/runtime-run-budget';
import { continueOnBudget } from '../../src/services/runtime-budget-continuation';
import { PANEL_AUTO_CONTINUE_MAX } from '../../src/services/runtime-budget-continuation.constants';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

type Ending = 'thrown' | 'event' | 'done';

const event = (type: string, payload: object): RuntimeEvent =>
  ({ type, payload }) as unknown as RuntimeEvent;
const step = event('tool.completed', { status: 'succeeded' });
const spentEvent = event('run.failed', { reason: { code: 'RUNTIME_BUDGET_EXHAUSTED' } });

/** A run scripted to end each way in turn; returns what the panel and the runs saw. */
async function drive(
  endings: readonly Ending[],
  options: { works?: boolean; prompt?: string; refusal?: RuntimeEvent } = {},
) {
  const shown: string[] = [];
  const requests: string[] = [];
  const stop = new AbortController();
  const input = {
    prompt: options.prompt ?? 'the task',
    requestId: 'r1',
    threadId: 't1',
    fileIds: ['f1'],
    signal: stop.signal,
    onEvent: (seen: RuntimeEvent) => shown.push(seen.type),
  } as unknown as RuntimeStudioInput;
  let index = 0;
  const run = vi.fn(async ({ input: now }: { input: RuntimeStudioInput }) => {
    requests.push(now.requestId);
    const ending = endings[index] ?? 'done';
    index += 1;
    if (options.works !== false) now.onEvent(step);
    if (options.refusal !== undefined) now.onEvent(options.refusal);
    if (ending === 'event') now.onEvent(spentEvent);
    if (ending === 'thrown') throw new RuntimeBudgetExhaustedError('model turn');
    await Promise.resolve();
  });
  const outcome = await continueOnBudget({ input }, run).then(
    () => 'ok',
    (error: unknown) => (error as Error).message,
  );
  return { outcome, runs: run.mock.calls.length, shown, requests, run };
}

describe('the panel carries on when the step allowance is spent', () => {
  // 30 different runs: 1 to 10 spent budgets, ending as a throw, an event, or both in turn.
  const cases = Array.from({ length: 30 }, (_, i) => {
    const spent = (i % PANEL_AUTO_CONTINUE_MAX) + 1;
    const kind = Math.floor(i / PANEL_AUTO_CONTINUE_MAX);
    return Array.from({ length: spent }, (__, n): Ending =>
      kind === 0 || (kind === 2 && n % 2 === 0) ? 'thrown' : 'event',
    );
  });

  it.each(cases.map((endings, i) => [i + 1, endings] as const))(
    'run %i finishes without ever showing the budget failure',
    async (_, endings) => {
      const result = await drive(endings);
      expect(result.outcome).toBe('ok');
      expect(result.runs).toBe(endings.length + 1);
      expect(result.shown).not.toContain('run.failed');
      expect(new Set(result.requests).size).toBe(result.runs);
    },
  );

  it('sends the continuation prompt and not the attachments again', async () => {
    const { run } = await drive(['thrown']);
    const second = run.mock.calls[1]?.[0].input;
    expect(second?.prompt).toContain('budget was used up');
    expect(second?.fileIds).toBeUndefined();
  });

  it('does not continue a request that carries its own limits', async () => {
    const task = 'ONE FILE ONLY: src/a.ts, at most 2 read calls. Fix the typo.';
    const result = await drive(['thrown', 'thrown'], { prompt: task });
    expect(result.runs).toBe(1);
  });

  it.each([
    ['a refused tool', event('tool.completed', { status: 'denied' })],
    ['a cancelled tool', event('tool.completed', { status: 'cancelled' })],
    ['a blocked run', event('run.blocked', {})],
  ])('does not continue after %s, even when the budget is spent too', async (_, refusal) => {
    const result = await drive(['thrown', 'thrown'], { refusal });
    expect(result.runs).toBe(1);
    expect(result.outcome).toContain('model turn budget');
  });

  it('stops at once when a run did no successful step', async () => {
    const result = await drive(['thrown', 'thrown'], { works: false });
    expect(result.runs).toBe(1);
    expect(result.outcome).toContain('model turn budget');
  });

  it('shows the failure once the continuations are used up', async () => {
    const result = await drive(Array.from({ length: 20 }, (): Ending => 'event'));
    expect(result.runs).toBe(PANEL_AUTO_CONTINUE_MAX + 1);
    expect(result.shown.filter((type) => type === 'run.failed')).toHaveLength(1);
  });

  it('does not swallow any other error', async () => {
    const input = { signal: new AbortController().signal } as unknown as RuntimeStudioInput;
    await expect(
      continueOnBudget({ input }, () => Promise.reject(new Error('network down'))),
    ).rejects.toThrow('network down');
  });
});
