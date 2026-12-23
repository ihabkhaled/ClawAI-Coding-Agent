import { describe, expect, it } from 'vitest';

import { goalModeExtra } from '../../src/webview/extras/goal-mode-extra';
import { toGoalModeStatusMessage } from '../../src/webview/goal-mode-markup';

const status = {
  runId: 'goal:1',
  statement: 'Fix login',
  checks: [{ id: 'check-1', text: 'npm test', state: 'open' as const }],
  usageText: 'Turns 0 of 3',
  stateText: 'Working',
  outcome: 'continue' as const,
};

describe('goal mode markup', () => {
  it('stays hidden until its script shows it, and requires all three limits', () => {
    const markup = goalModeExtra.markup?.((message) => message) ?? '';

    expect(markup).toContain('<div id="goalMode" class="goal-mode" hidden');
    for (const id of ['goalMaxTurns', 'goalMaxMinutes', 'goalMaxSpend']) {
      expect(markup).toMatch(new RegExp(`id="${id}"[^>]* required`, 'u'));
    }
  });

  it('sends every visible text through the translator', () => {
    const markup = goalModeExtra.markup?.(() => '~') ?? '';
    const texts = [...markup.matchAll(/>([^<]+)</gu)].map((match) => match[1]?.trim() ?? '');

    expect(texts.filter((text) => text !== '' && text !== '~')).toEqual([]);
  });

  it('accepts a complete status and drops a malformed one', () => {
    expect(toGoalModeStatusMessage(status)).toEqual({ type: 'goalModeStatus', ...status });
    expect(toGoalModeStatusMessage({ ...status, checks: [] })).toBeNull();
  });
});
