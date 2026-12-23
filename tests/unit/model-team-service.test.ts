import { describe, expect, it, vi } from 'vitest';

import { MODEL_TEAM_DECISION_TITLE } from '../../src/core/model-team.constants';
import { reviewWithModelTeam } from '../../src/services/model-team-service';

import type {
  ModelTeamBrief,
  ModelTeamHelper,
  ModelTeamLimits,
} from '../../src/core/model-team.types';
import type { ModelHelperRequest } from '../../src/services/feature-host.types';
import type { ModelTeamServicePorts } from '../../src/services/model-team-service.types';

const brief: ModelTeamBrief = {
  task: 'Fix the loop',
  diff: 'diff --git a/src/a.ts b/src/a.ts\n+new\n',
  changedPaths: ['src/a.ts'],
  omittedFiles: 0,
  truncated: false,
};
const one: ModelTeamHelper = { key: 'P1:one', provider: 'P1', displayName: 'One' };
const two: ModelTeamHelper = { key: 'P2:two', provider: 'P2', displayName: 'Two' };
const wide: ModelTeamLimits = { calls: 8, tokens: 500_000, rounds: 1, seconds: 60 };

function answer(...titles: string[]): string {
  return JSON.stringify({
    findings: titles.map((title) => ({
      title,
      severity: 'high',
      confidence: 'high',
      path: 'src/a.ts',
      line: 1,
      evidence: 'e',
      impact: 'i',
      fix: 'f',
    })),
  });
}

function decisions(...entries: [string, string][]): string {
  return JSON.stringify({
    decisions: entries.map(([id, decision]) => ({ id, decision, reason: `because ${id}` })),
  });
}

type Ask = (request: ModelHelperRequest, signal?: AbortSignal) => Promise<string>;

function review(
  ask: Ask,
  options: {
    helpers?: readonly ModelTeamHelper[];
    limits?: ModelTeamLimits;
    signal?: AbortSignal;
    consent?: ModelTeamServicePorts['consent'];
  } = {},
) {
  return reviewWithModelTeam(
    {
      models: { ask },
      consent: options.consent ?? (() => Promise.resolve(true)),
      now: () => new Date(0),
      unreadableAnswer: () => 'unreadable',
      consentMissing: () => 'not allowed',
    },
    {
      brief,
      helpers: options.helpers ?? [one, two],
      limits: options.limits ?? wide,
      primary: 'Primary',
      signal: options.signal ?? new AbortController().signal,
    },
  );
}

function isDecision(request: ModelHelperRequest): boolean {
  return request.title === MODEL_TEAM_DECISION_TITLE;
}

describe('reviewWithModelTeam', () => {
  it('asks each helper, then lets the primary decide with a reason', async () => {
    const ask = vi.fn<Ask>(async (request) => {
      if (isDecision(request)) return decisions(['F1', 'accept'], ['F2', 'reject']);
      return answer(request.modelKey === one.key ? 'From one' : 'From two');
    });
    const report = await review(ask);

    expect(ask.mock.calls.map(([request]) => request.modelKey)).toEqual([
      one.key,
      two.key,
      undefined,
    ]);
    expect(
      report.findings.map(({ helper, decision, reason }) => [helper, decision, reason]),
    ).toEqual([
      ['One', 'accepted', 'because F1'],
      ['Two', 'rejected', 'because F2'],
    ]);
    expect(report).toMatchObject({ rounds: 1, primary: 'Primary', usage: { calls: 2 } });
    expect(report.stoppedBy).toBeUndefined();
  });

  it('judges the same finding from two helpers once', async () => {
    const report = await review(async (request) =>
      isDecision(request) ? decisions(['F1', 'accept']) : answer('Same'),
    );
    expect(report.findings).toHaveLength(1);
  });

  it('goes on without a helper that fails, and records why', async () => {
    const report = await review(async (request) => {
      if (isDecision(request)) return decisions(['F1', 'accept']);
      if (request.modelKey === one.key) throw new Error('provider is down');
      return answer('From two');
    });
    expect(report.findings).toHaveLength(1);
    expect(report.helpers[0]).toMatchObject({ calls: 1, findings: 0, failure: 'provider is down' });
    expect(report.helpers[0]?.tokens).toBeGreaterThan(0);
  });

  it('records an answer that is not in the agreed shape', async () => {
    const ask = vi.fn<Ask>(async () => 'All good!');
    const report = await review(ask, { helpers: [one] });
    expect(report.findings).toEqual([]);
    expect(report.helpers[0]?.failure).toBe('unreadable');
    // Nothing to judge, so the primary is not asked.
    expect(ask).toHaveBeenCalledOnce();
  });

  it('sends nothing to a provider that was not allowed', async () => {
    const ask = vi.fn<Ask>(async (request) => (isDecision(request) ? '' : answer()));
    const report = await review(ask, { consent: async (helper) => helper.key === two.key });
    expect(ask.mock.calls.every(([request]) => request.modelKey === two.key)).toBe(true);
    expect(report.helpers[0]).toMatchObject({ calls: 0, failure: 'not allowed' });
  });

  it('stops helpers at the call ceiling even when they are asked together', async () => {
    const ask = vi.fn<Ask>(async (request) =>
      isDecision(request) ? decisions(['F1', 'accept']) : answer('Found'),
    );
    const report = await review(ask, { limits: { ...wide, calls: 1, rounds: 2 } });
    expect(ask.mock.calls.filter(([request]) => !isDecision(request))).toHaveLength(1);
    expect(report).toMatchObject({ stoppedBy: 'calls', rounds: 1 });
    // The primary still judged what was found.
    expect(report.findings[0]?.decision).toBe('accepted');
  });

  it('asks nobody when the token ceiling has no room for a question and its judgement', async () => {
    const ask = vi.fn<Ask>(async () => answer());
    const report = await review(ask, { limits: { ...wide, tokens: 10_000 } });
    expect(ask).not.toHaveBeenCalled();
    expect(report).toMatchObject({
      stoppedBy: 'tokens',
      rounds: 0,
      usage: { calls: 0, tokens: 0 },
    });
  });

  it('defers findings when a helper answer used up the budget', async () => {
    const report = await review(
      async (request) =>
        isDecision(request)
          ? decisions(['F1', 'accept'])
          : `${'x'.repeat(100_000)}${answer('Late')}`,
      { helpers: [one], limits: { ...wide, tokens: 20_000 } },
    );
    expect(report.findings[0]).toMatchObject({ decision: 'deferred', deferral: 'budget' });
  });

  it('defers what the primary did not answer', async () => {
    const report = await review(
      async (request) => {
        if (isDecision(request)) throw new Error('down');
        return answer('Found');
      },
      { helpers: [one] },
    );
    expect(report.findings[0]).toMatchObject({ decision: 'deferred', deferral: 'no-answer' });
  });

  it('never holds more than two rounds, and shows the second one the decisions', async () => {
    let round = 0;
    const prompts: string[] = [];
    const report = await review(
      async (request) => {
        if (isDecision(request)) return decisions([`F${String(round)}`, 'reject']);
        round += 1;
        prompts.push(request.prompt);
        return answer(`Round ${String(round)}`);
      },
      { helpers: [one], limits: { ...wide, rounds: 2 } },
    );
    expect(report.rounds).toBe(2);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toContain('because F1');
    expect(prompts[1]).toContain('because F1');
  });

  it('ends early when nobody finds anything', async () => {
    const ask = vi.fn<Ask>(async () => answer());
    await review(ask, { helpers: [one], limits: { ...wide, rounds: 2 } });
    expect(ask).toHaveBeenCalledOnce();
  });

  it('ends with a report when the user stops it', async () => {
    const controller = new AbortController();
    const report = await review(
      (_request, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
          controller.abort();
        }),
      { signal: controller.signal, helpers: [one] },
    );
    expect(report).toMatchObject({ stoppedBy: 'user', findings: [] });
    expect(report.helpers[0]?.failure).toBeUndefined();
  });
});
