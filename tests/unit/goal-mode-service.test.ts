import { describe, expect, it } from 'vitest';

import { GoalModeService } from '../../src/services/goal-mode-service';

import type { GoalLoopLimitsInput } from '../../src/core/goal-loop.types';

function validLimits(overrides: Partial<GoalLoopLimitsInput> = {}): GoalLoopLimitsInput {
  return { minutes: 10, spendUsd: 1, turns: 5, ...overrides };
}

describe('GoalModeService.start', () => {
  it('declares the goal and reports the check ids the run must resolve', () => {
    const service = new GoalModeService();

    const result = service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    expect(result).toEqual({
      checks: [{ id: 'check-1', text: 'tests pass' }],
      started: true,
    });
  });

  it('refuses to start when a required limit is invalid, and stores nothing', () => {
    const service = new GoalModeService();

    const result = service.start(
      'run-1',
      'Ship the fix',
      ['tests pass'],
      validLimits({ turns: 0 }),
    );

    expect(result).toMatchObject({ started: false });
    expect(service.status('run-1')).toBeUndefined();
  });

  it('refuses to start with no checks, which could not be held to anything', () => {
    const service = new GoalModeService();

    const result = service.start('run-1', 'Ship the fix', [], validLimits());

    expect(result).toMatchObject({ started: false });
  });
});

describe('GoalModeService.recordTurn', () => {
  it('accumulates usage and keeps going while every limit still has room', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    const decision = service.recordTurn('run-1', 100_000, 1_000);

    expect(decision).toEqual({ outcome: 'continue' });
    expect(service.status('run-1')?.usage).toEqual({
      elapsedMs: 1_000,
      spendMicroUsd: 100_000,
      turnsUsed: 1,
    });
  });

  it('stops on the turn budget once it is reached', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits({ turns: 1 }));

    const decision = service.recordTurn('run-1', 0, 0);

    expect(decision).toEqual({ exhausted: 'turns', outcome: 'stop-budget' });
  });

  it('reports nothing for a run that never started goal mode', () => {
    const service = new GoalModeService();

    expect(service.recordTurn('run-1', 0, 0)).toBeUndefined();
  });
});

describe('GoalModeService.recordCheck', () => {
  it('ends the goal once the check passes, and opens it again when it later fails', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    service.recordCheck('run-1', 'check-1', true, 'exit 0');
    expect(service.recordTurn('run-1', 0, 0)).toEqual({ outcome: 'stop-met' });

    service.recordCheck('run-1', 'check-1', false, 'exit 1');
    expect(service.recordTurn('run-1', 0, 0)).toEqual({ outcome: 'continue' });
  });
});

describe('GoalModeService.recordUsage', () => {
  it('adds spend without counting a turn', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    expect(service.recordUsage('run-1', 1_000_000, 5)).toEqual({
      exhausted: 'spend',
      outcome: 'stop-budget',
    });
    expect(service.status('run-1')?.usage).toEqual({
      elapsedMs: 5,
      spendMicroUsd: 1_000_000,
      turnsUsed: 0,
    });
  });
});

describe('GoalModeService.requestStop', () => {
  it('takes effect at once, and stays in effect for the next turn', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    expect(service.requestStop('run-1')).toEqual({ outcome: 'stop-stopped' });
    expect(service.recordTurn('run-1', 0, 0)).toEqual({ outcome: 'stop-stopped' });
  });

  it('reports nothing for a run that never started goal mode', () => {
    const service = new GoalModeService();

    expect(service.requestStop('run-1')).toBeUndefined();
  });
});

describe('GoalModeService.clear', () => {
  it('drops the run state so a later status reports nothing', () => {
    const service = new GoalModeService();
    service.start('run-1', 'Ship the fix', ['tests pass'], validLimits());

    service.clear('run-1');

    expect(service.status('run-1')).toBeUndefined();
  });
});
