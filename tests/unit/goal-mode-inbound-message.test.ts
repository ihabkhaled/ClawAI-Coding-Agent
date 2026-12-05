import { describe, expect, it } from 'vitest';

import { parseGoalModeInboundMessage } from '../../src/webview/goal-mode-inbound-message';

const requestId = '11111111-1111-4111-8111-111111111111';

describe('parseGoalModeInboundMessage', () => {
  it('parses a start request with its statement, checks and three limits', () => {
    const message = parseGoalModeInboundMessage({
      checks: ['tests pass'],
      maxMinutes: 10,
      maxSpendUsd: 1,
      maxTurns: 5,
      requestId,
      statement: 'Ship the fix',
      type: 'goalModeStart',
    });

    expect(message).toMatchObject({ statement: 'Ship the fix', type: 'goalModeStart' });
  });

  it('parses a stop request', () => {
    const message = parseGoalModeInboundMessage({ requestId, type: 'goalModeStop' });

    expect(message).toEqual({ requestId, type: 'goalModeStop' });
  });

  it('refuses a start request with no checks, rather than inventing one', () => {
    const message = parseGoalModeInboundMessage({
      checks: [],
      maxMinutes: 10,
      maxSpendUsd: 1,
      maxTurns: 5,
      requestId,
      statement: 'Ship the fix',
      type: 'goalModeStart',
    });

    expect(message).toBeNull();
  });

  it('refuses more checks than a reader can hold at once', () => {
    const message = parseGoalModeInboundMessage({
      checks: Array.from({ length: 13 }, (_, index) => `check ${String(index)}`),
      maxMinutes: 10,
      maxSpendUsd: 1,
      maxTurns: 5,
      requestId,
      statement: 'Ship the fix',
      type: 'goalModeStart',
    });

    expect(message).toBeNull();
  });

  it('refuses an empty statement', () => {
    const message = parseGoalModeInboundMessage({
      checks: ['tests pass'],
      maxMinutes: 10,
      maxSpendUsd: 1,
      maxTurns: 5,
      requestId,
      statement: '   ',
      type: 'goalModeStart',
    });

    expect(message).toBeNull();
  });

  it('refuses a request id that is not a uuid', () => {
    const message = parseGoalModeInboundMessage({ requestId: 'not-a-uuid', type: 'goalModeStop' });

    expect(message).toBeNull();
  });

  it('refuses an unknown message type', () => {
    expect(parseGoalModeInboundMessage({ requestId, type: 'somethingElse' })).toBeNull();
  });

  it('refuses a value that is not an object at all', () => {
    expect(parseGoalModeInboundMessage('goalModeStart')).toBeNull();
  });
});
