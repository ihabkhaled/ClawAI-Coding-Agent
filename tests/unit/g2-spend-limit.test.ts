import { afterEach, describe, expect, it, vi } from 'vitest';

const reader = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock('../../src/headless/spend-guard', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../src/headless/spend-guard')),
  accountSpendReader: () => reader.read,
}));

import { spendNotice } from '../../src/headless/headless-spend-notice';
import { SPEND_READ_INTERVAL_MS } from '../../src/headless/spend-guard.constants';
import { withSpendLimit } from '../../src/sdk/agent-spend-limit';

import type { GoalSpendReading } from '../../src/core/goal-spend.types';
import type { HeadlessInvocation } from '../../src/headless/headless-args.types';
import type { AgentResult } from '../../src/sdk/create-agent.types';

const reading = (used: number): GoalSpendReading => ({ tokens: { used, periodKey: '2026-12' } });
const config = { auth: { token: 'x' }, backendUrl: 'https://claw.local/api/v1' };
const completed: AgentResult = {
  outcome: 'completed',
  exitCode: 0,
  toolCalls: 0,
  deniedCalls: 0,
  text: 'done',
};

describe('the SDK holds a run to maxSpendUsd', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('leaves a run alone when no limit is given, and reads nothing', async () => {
    reader.read.mockReset();
    const run = vi.fn(async () => completed);

    expect(await withSpendLimit(config, {}, run)).toBe(completed);
    expect(reader.read).not.toHaveBeenCalled();
  });

  it('refuses a limit that is not an amount, before any reading', async () => {
    reader.read.mockReset();

    await expect(withSpendLimit(config, { maxSpendUsd: 0 }, async () => completed)).rejects.toThrow(
      RangeError,
    );
    await expect(
      withSpendLimit(config, { maxSpendUsd: Number.NaN }, async () => completed),
    ).rejects.toThrow(RangeError);
    expect(reader.read).not.toHaveBeenCalled();
  });

  it('starts nothing when the account cannot be read', async () => {
    reader.read.mockReset().mockRejectedValue(new Error('offline'));
    const run = vi.fn(async () => completed);

    const result = await withSpendLimit(config, { maxSpendUsd: 1 }, run);

    expect(run).not.toHaveBeenCalled();
    expect(result).toMatchObject({ outcome: 'failed', exitCode: 1 });
    expect(result.error).toContain('Nothing was started');
  });

  it('ends the run as exhausted when the account spent the limit', async () => {
    reader.read.mockReset().mockResolvedValueOnce(reading(0)).mockResolvedValue(reading(2_000_000));
    const run = vi.fn(
      (options: { signal?: AbortSignal | undefined }) =>
        new Promise<AgentResult>((resolve) => {
          options.signal?.addEventListener('abort', () => {
            resolve({ ...completed, outcome: 'cancelled', exitCode: 130 });
          });
        }),
    );

    vi.useFakeTimers();
    const pending = withSpendLimit(config, { maxSpendUsd: 1 }, run);
    await vi.advanceTimersByTimeAsync(SPEND_READ_INTERVAL_MS);
    const result = await pending;

    expect(result).toMatchObject({ outcome: 'exhausted', exitCode: 5 });
    expect(result.error).toContain('--max-spend');
  });

  it('reports a finished run as finished even if the limit was passed on its last turn', async () => {
    reader.read.mockReset().mockResolvedValueOnce(reading(0)).mockResolvedValue(reading(2_000_000));
    const run = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return completed;
    });

    const result = await withSpendLimit(config, { maxSpendUsd: 1 }, run);

    expect(result.outcome).toBe('completed');
  });
});

describe('the command line says what it can spend before a run', () => {
  const base: HeadlessInvocation = { autoContinue: 3 } as HeadlessInvocation;

  it('names the number of runs and the flag that caps the dollars', () => {
    const text = spendNotice(base);

    expect(text).toContain('up to 4 runs');
    expect(text).toContain('--max-spend');
  });

  it('is silent with a limit, with --quiet, or when only one run can start', () => {
    expect(spendNotice({ ...base, maxSpendMicroUsd: 1_000_000 })).toBeUndefined();
    expect(spendNotice({ ...base, quiet: true })).toBeUndefined();
    expect(spendNotice({ ...base, autoContinue: 0 })).toBeUndefined();
  });
});
