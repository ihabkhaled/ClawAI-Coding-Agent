import { describe, expect, it, vi } from 'vitest';

import { ghRunner } from '../../src/services/pull-request-gh-runner';
import { PullRequestReviewService } from '../../src/services/pull-request-review-service';
import { fakePemBegin } from '../helpers/fake-secrets';

import type { CommandResult } from '../../src/core/command-spec';
import type { PullRequestCandidate } from '../../src/core/pull-request-review.types';
import type { GhRunner } from '../../src/sdk/pr-tool.types';
import type { PullRequestReviewDependencies } from '../../src/services/pull-request-review-service.types';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const CANDIDATE: PullRequestCandidate = { number: 7, title: 'Add', commit: A, draft: false };
const DIFF = 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const a = 1 / 0;';
const FINDING = {
  title: 'Infinity',
  severity: 'high',
  confidence: 'high',
  path: 'a.ts',
  line: 1,
  code: 'const a = 1 / 0;',
  detail: 'It is Infinity.',
  remediation: 'Do not.',
};

const row = (number: number, commit = A, isDraft = false) => ({
  number,
  title: `PR ${String(number)}`,
  headRefOid: commit,
  isDraft,
});

function harness(options: { enabled?: boolean; autoStart?: boolean } = {}) {
  const state = {
    requested: [row(7)] as object[],
    before: [] as object[],
    heads: [A],
    diff: DIFF,
    listFails: false,
    epoch: '1:1',
    stored: undefined as unknown,
    settings: { enabled: true, autoStart: false, intervalMs: 600_000, ...options },
    workspace: { key: 'folder', path: '/work' } as { key: string; path: string } | undefined,
  };
  const calls: (readonly string[])[] = [];
  const answer = (stdout: string, exitCode = 0) =>
    Promise.resolve({ exitCode, stdout, stderr: '', timedOut: false, aborted: false });
  const gh: GhRunner = (args) => {
    calls.push(args);
    if (args[1] === 'list') {
      const asked = args.includes('review-requested:@me');
      return answer(
        JSON.stringify(asked ? state.requested : state.before),
        state.listFails ? 1 : 0,
      );
    }
    if (args[1] === 'diff') return answer(state.diff);
    const head = state.heads.length > 1 ? state.heads.shift() : state.heads[0];
    return answer(
      JSON.stringify({ number: 7, title: 'Add', url: '', state: 'OPEN', headRefOid: head }),
    );
  };
  const timers: { callback: () => void; delay: number }[] = [];
  const ask = vi.fn(async () => JSON.stringify([FINDING, { ...FINDING, line: 40 }]));
  const notify = { offer: vi.fn(), finished: vi.fn(), stopped: vi.fn() };
  const findings = { record: vi.fn(), discard: vi.fn() };
  const dependencies: PullRequestReviewDependencies = {
    workspace: () => state.workspace,
    settings: () => state.settings,
    epoch: () => state.epoch,
    gh,
    models: { ask },
    findings,
    records: {
      read: () => state.stored,
      write: async (records) => {
        state.stored = records;
      },
    },
    timers: {
      set: (callback, delay) => {
        const entry = { callback, delay };
        timers.push(entry);
        return entry;
      },
      clear: (handle) => {
        const index = timers.indexOf(handle as (typeof timers)[number]);
        if (index >= 0) timers.splice(index, 1);
      },
    },
    isExcluded: () => (path: string) => path === 'secret/plan.ts',
    nonce: () => 'NONCE',
    log: vi.fn(),
    notify,
  };
  const service = new PullRequestReviewService(dependencies);
  const fire = async (): Promise<void> => {
    timers.shift()?.callback();
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  return { state, calls, timers, ask, notify, findings, service, fire };
}

describe('the watch', () => {
  it('does nothing at all while the setting is off', () => {
    const { service, timers, calls } = harness({ enabled: false });
    service.start();
    expect(timers).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('offers a pull request once per commit and starts nothing by itself', async () => {
    const { service, state, notify, ask, fire, timers } = harness();
    service.start();
    await fire();
    expect(notify.offer).toHaveBeenCalledTimes(1);
    expect(notify.offer).toHaveBeenLastCalledWith([expect.objectContaining({ number: 7 })]);
    expect(timers[0]?.delay).toBe(600_000);
    await fire();
    expect(notify.offer).toHaveBeenCalledTimes(1);
    state.requested = [row(7, B)];
    await fire();
    expect(notify.offer).toHaveBeenCalledTimes(2);
    expect(ask).not.toHaveBeenCalled();
  });

  it('reviews by itself only with the second setting, and at most ten times', async () => {
    const { service, state, notify, ask, fire } = harness({ autoStart: true });
    service.start();
    await fire();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(notify.finished).toHaveBeenCalledWith(expect.objectContaining({ reviewed: true }));
    state.requested = Array.from({ length: 12 }, (_, index) => row(index + 20));
    await fire();
    expect(ask).toHaveBeenCalledTimes(10);
    expect(notify.offer).toHaveBeenCalledWith(expect.objectContaining({ length: 3 }));
  });

  it('backs off on failure and gives up after six in a row', async () => {
    const { service, state, notify, fire, timers } = harness();
    state.listFails = true;
    service.start();
    await fire();
    expect(timers[0]?.delay).toBe(1_200_000);
    for (let index = 0; index < 5; index += 1) await fire();
    expect(timers).toEqual([]);
    expect(notify.stopped).toHaveBeenCalledTimes(1);
    service.resume();
    expect(timers).toHaveLength(1);
  });

  it('reads nothing without a trusted folder, and nothing after it is stopped', async () => {
    const { service, state, calls, fire, timers } = harness();
    state.workspace = undefined;
    service.start();
    await fire();
    expect(calls).toEqual([]);
    service.stop();
    expect(timers).toEqual([]);
  });
});

describe('a review', () => {
  it('reports only what matches the diff, and never writes to GitHub', async () => {
    const { service, findings, calls } = harness();
    const outcome = await service.review(CANDIDATE);
    expect(outcome).toMatchObject({ reviewed: true, dropped: 1, omitted: 0 });
    expect(findings.record).toHaveBeenCalledWith([
      expect.objectContaining({ title: '#7: Infinity', path: 'a.ts', line: 1 }),
    ]);
    const used = new Set(calls.map((args) => args.slice(0, 2).join(' ')));
    expect([...used].sort()).toEqual(['pr diff', 'pr view']);
  });

  it('sends neither an excluded file nor the body of a key, and counts them as left out', async () => {
    const begin = fakePemBegin('PRIVATE KEY');
    const { service, ask, state } = harness();
    state.diff = [
      DIFF,
      'diff --git a/secret/plan.ts b/secret/plan.ts',
      '+++ b/secret/plan.ts',
      '@@ -0,0 +1 @@',
      '+the private plan',
      'diff --git a/fixture.ts b/fixture.ts',
      '+++ b/fixture.ts',
      '@@ -0,0 +1,3 @@',
      `+${begin}`,
      '+MIIBVgIBADANBgkqhkiG9w0BAQEFAASC',
      '+-----END PRIVATE KEY-----',
    ].join('\n');

    const outcome = await service.review(CANDIDATE);

    const sent = JSON.stringify(ask.mock.calls);
    expect(sent).not.toContain('the private plan');
    expect(sent).not.toContain('MIIBVgIBADANBgkqhkiG9w0BAQEFAASC');
    expect(sent).toContain('const a = 1');
    expect(outcome).toMatchObject({ reviewed: true, omitted: 2 });
  });

  it('never reviews the same commit twice, also after a restart', async () => {
    const first = harness();
    await first.service.review(CANDIDATE);
    const second = harness();
    second.state.stored = first.state.stored;
    expect(await second.service.review(CANDIDATE)).toMatchObject({ reason: 'already-reviewed' });
    expect(await second.service.waiting()).toEqual([]);
    expect(second.ask).not.toHaveBeenCalled();
  });

  it('replaces the findings of an earlier commit', async () => {
    const { service, state, findings } = harness();
    await service.review(CANDIDATE);
    state.heads = [B];
    await service.review({ ...CANDIDATE, commit: B });
    expect(findings.discard).toHaveBeenLastCalledWith([
      expect.objectContaining({ title: '#7: Infinity' }),
    ]);
  });

  it('refuses when the branch moves while it is read, before asking a model', async () => {
    const { service, state, ask } = harness();
    state.heads = [A, B];
    expect(await service.review(CANDIDATE)).toMatchObject({ reviewed: false, reason: 'changed' });
    expect(ask).not.toHaveBeenCalled();
  });

  it('drops the answer when the account or workspace changed meanwhile', async () => {
    const { service, state, ask, findings } = harness();
    ask.mockImplementationOnce(async () => {
      state.epoch = '2:1';
      return JSON.stringify([FINDING]);
    });
    expect(await service.review(CANDIDATE)).toMatchObject({ reason: 'stopped' });
    expect(findings.record).not.toHaveBeenCalled();
  });

  it('does not call an unreadable answer a clean review, and lets it be tried again', async () => {
    const { service, ask } = harness();
    ask.mockResolvedValueOnce('LGTM');
    expect(await service.review(CANDIDATE)).toMatchObject({ reason: 'unreadable-answer' });
    expect(await service.review(CANDIDATE)).toMatchObject({ reviewed: true });
  });

  it('refuses a second review at the same time, an empty diff and a failed model', async () => {
    const { service, state, ask } = harness();
    const running = service.review(CANDIDATE);
    expect(await service.review({ ...CANDIDATE, number: 8 })).toMatchObject({ reason: 'busy' });
    await running;
    const other = { ...CANDIDATE, number: 9 };
    state.diff = '';
    expect(await service.review(other)).toMatchObject({ reason: 'nothing-readable' });
    state.diff = DIFF;
    ask.mockRejectedValueOnce(new Error('offline'));
    expect(await service.review(other)).toMatchObject({ reason: 'failed' });
  });
});

describe('ghRunner', () => {
  const result = { stdout: 'x', stderr: '', exitCode: 0, truncated: true } as CommandResult;

  it('treats a cut answer as a failure only when it has to be whole', async () => {
    const run = async (): Promise<CommandResult> => result;
    expect(await ghRunner(run)([], '/work')).toMatchObject({ exitCode: 0, stdout: 'x' });
    expect(await ghRunner(run, true)([], '/work')).toMatchObject({ exitCode: -1, stdout: '' });
  });
});
