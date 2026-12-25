import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
}));

import { toGoalModeStatusPayload } from '../../src/services/goal-mode-wording';

import type { GoalModeView } from '../../src/services/goal-mode-runner.types';

const view: GoalModeView = {
  runId: 'goal:1',
  state: 'running',
  status: {
    goal: { statement: 'Fix login', checks: [] },
    limits: { maxTurns: 5, maxWallClockMs: 600_000, maxSpendMicroUsd: 1_000_000 },
    usage: { turnsUsed: 1, elapsedMs: 60_000, spendMicroUsd: 0 },
  },
};

describe('the spend a goal shows', () => {
  it('is an amount when ClawAI reports what was taken', () => {
    expect(toGoalModeStatusPayload(view, 'en').usageText).toContain('Spend $0.00 of $1.00');
  });

  it('is unknown, with the token count, when ClawAI reports no cost', () => {
    const { usageText } = toGoalModeStatusPayload({ ...view, unpricedTokens: 12_345 }, 'en');

    expect(usageText).toContain('Spend unknown: ClawAI reported no cost for 12,345 tokens');
    expect(usageText).not.toContain('Spend $');
  });
});
