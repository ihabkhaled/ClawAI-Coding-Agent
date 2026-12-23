import { describe, expect, it } from 'vitest';

import { parseGoalModeInboundMessage } from '../../src/core/goal-mode-inbound-message';

const start = {
  checks: [{ kind: 'command', text: 'npm test' }],
  maxMinutes: 10,
  maxSpendUsd: 1,
  maxTurns: 5,
  statement: 'Ship the fix',
  type: 'goalModeStart',
};

describe('parseGoalModeInboundMessage', () => {
  it('parses a start request with its statement, checks and three limits', () => {
    expect(parseGoalModeInboundMessage(start)).toEqual(start);
  });

  it('parses a stop and a sync', () => {
    expect(parseGoalModeInboundMessage({ type: 'goalModeStop' })).toEqual({ type: 'goalModeStop' });
    expect(parseGoalModeInboundMessage({ type: 'goalModeSync' })).toEqual({ type: 'goalModeSync' });
  });

  it('parses an answer, with an empty note when none was typed', () => {
    expect(parseGoalModeInboundMessage({ type: 'goalModeAnswer', passed: false })).toEqual({
      type: 'goalModeAnswer',
      passed: false,
      note: '',
    });
  });

  it.each([
    ['no checks', { checks: [] }],
    ['too many checks', { checks: Array.from({ length: 13 }, () => start.checks[0]) }],
    ['an unknown kind of check', { checks: [{ kind: 'model', text: 'trust me' }] }],
    ['an empty check', { checks: [{ kind: 'command', text: '  ' }] }],
    ['an empty statement', { statement: '   ' }],
    ['a missing spend limit', { maxSpendUsd: null }],
    ['a missing turn limit', { maxTurns: undefined }],
    ['a missing time limit', { maxMinutes: '' }],
  ])('refuses a start request with %s', (_name, patch) => {
    expect(parseGoalModeInboundMessage({ ...start, ...patch })).toBeNull();
  });

  it('refuses an unknown message and a value that is no object', () => {
    expect(parseGoalModeInboundMessage({ type: 'goalModeEditChecks' })).toBeNull();
    expect(parseGoalModeInboundMessage('goalModeStart')).toBeNull();
  });
});
