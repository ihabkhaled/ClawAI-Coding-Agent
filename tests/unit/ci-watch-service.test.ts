import { describe, expect, it, vi } from 'vitest';

import { readCiChecks } from '../../src/core/ci-watch';
import { CiWatchService } from '../../src/services/ci-watch-service';

import type { CiChange, CiCheckReading } from '../../src/core/ci-watch.types';
import type {
  CiHead,
  CiWatchRequest,
  CiWatchSource,
} from '../../src/services/ci-watch-service.types';

const TIME_LIMIT = 999_999;
const sha = (letter: string): string => letter.repeat(40);
const reading = (conclusion: string | null, status = 'completed'): CiCheckReading =>
  readCiChecks([{ name: 'unit', status, conclusion, html_url: null }], []);
const PASS = reading('success');
const FAIL = reading('failure');
const PENDING = reading(null, 'in_progress');
const NONE = readCiChecks([], []);

const request: CiWatchRequest = {
  cwd: '/repo',
  target: { kind: 'pull-request', number: 7 },
  maxAttempts: 3,
  timeLimitMs: TIME_LIMIT,
};

interface World {
  /** What each commit's checks say, in order; the last answer repeats. */
  readonly checks: Record<string, (CiCheckReading | Error)[]>;
  readonly logs?: Record<string, string>;
  /** The commits successive fix runs push. */
  readonly pushes?: string[];
  readonly change?: Partial<CiChange>;
}

function harness(world: World) {
  const state = { local: sha('a'), remote: sha('a'), branch: 'feat/x', clean: true, open: true };
  const pushes = [...(world.pushes ?? [])];
  const deadline: { fire?: () => void } = {};
  const delays: number[] = [];
  let lastFailing = '';
  const source = {
    head: vi.fn(async (): Promise<CiHead> => ({
      branch: 'feat/x',
      commit: state.remote,
      open: state.open,
    })),
    checks: vi.fn(async (_cwd: string, commit: string) => {
      lastFailing = commit;
      const answers = world.checks[commit] ?? [NONE];
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      if (answer instanceof Error) throw answer;
      return answer ?? NONE;
    }),
    logs: vi.fn(async () => world.logs?.[lastFailing] ?? `failure of ${lastFailing[0] ?? ''}`),
    checkout: vi.fn(async () => ({
      branch: state.branch,
      commit: state.local,
      clean: state.clean,
    })),
    changes: vi.fn(async () => ({
      paths: ['src/a.ts'],
      deletedPaths: [],
      addedLines: [],
      removedLines: [],
      ...world.change,
    })),
  } satisfies CiWatchSource;
  const fix = vi.fn(async (_prompt: string, _signal: AbortSignal) => {
    const next = pushes.shift();
    if (next !== undefined) {
      state.local = next;
      state.remote = next;
    }
  });
  const status = vi.fn();
  const timers = {
    set: (callback: () => void, delay: number): unknown => {
      if (delay === TIME_LIMIT) {
        deadline.fire = callback;
        return 'deadline';
      }
      delays.push(delay);
      return setTimeout(callback, 0);
    },
    clear: (handle: unknown): void => {
      if (handle !== 'deadline') clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
  };
  const canFix = vi.fn(() => true);
  const service = new CiWatchService({ source, timers, fix, canFix, status });
  return { service, source, fix, status, state, deadline, delays, canFix };
}

const run = (h: ReturnType<typeof harness>, patch: Partial<CiWatchRequest> = {}) =>
  h.service.run({ ...request, ...patch }, new AbortController().signal);

describe('CiWatchService', () => {
  it('reports a pass only after seeing the same checks green twice', async () => {
    const h = harness({ checks: { [sha('a')]: [PENDING, PASS] } });
    await expect(run(h)).resolves.toEqual({ end: 'passed', attempts: 0, commit: sha('a') });
    expect(h.source.checks).toHaveBeenCalledTimes(3);
    expect(h.delays).toEqual([15_000, 30_000]);
    expect(h.fix).not.toHaveBeenCalled();
  });

  it('fixes a failure and verifies the exact new commit', async () => {
    const h = harness({
      checks: { [sha('a')]: [FAIL], [sha('b')]: [PENDING, PASS] },
      pushes: [sha('b')],
    });
    await expect(run(h)).resolves.toEqual({ end: 'passed', attempts: 1, commit: sha('b') });
    expect(h.fix.mock.calls[0]?.[0]).toContain(sha('a'));
    expect(h.source.changes).toHaveBeenCalledWith('/repo', sha('a'), sha('b'), expect.anything());
    expect(h.status).toHaveBeenCalledWith({ phase: 'fixing', attempt: 1 });
  });

  it('stops at the attempt limit', async () => {
    const h = harness({
      checks: { [sha('a')]: [FAIL], [sha('b')]: [FAIL], [sha('c')]: [FAIL] },
      pushes: [sha('b'), sha('c')],
    });
    await expect(run(h, { maxAttempts: 2 })).resolves.toMatchObject({
      end: 'attempt-limit',
      attempts: 2,
    });
    expect(h.fix).toHaveBeenCalledTimes(2);
  });

  it('stops when the same failure comes back', async () => {
    const h = harness({
      checks: { [sha('a')]: [FAIL], [sha('b')]: [FAIL] },
      logs: { [sha('a')]: 'boom in 3s', [sha('b')]: 'boom in 4s' },
      pushes: [sha('b')],
    });
    await expect(run(h)).resolves.toMatchObject({ end: 'same-failure', attempts: 1 });
  });

  it('stops when the run pushed nothing', async () => {
    const h = harness({ checks: { [sha('a')]: [FAIL] } });
    await expect(run(h)).resolves.toMatchObject({ end: 'no-new-commit', attempts: 1 });
  });

  it('does not trust a green result after the fix touched the checks', async () => {
    const h = harness({
      checks: { [sha('a')]: [FAIL], [sha('b')]: [PASS] },
      pushes: [sha('b')],
      change: { paths: ['.github/workflows/ci.yml'] },
    });
    await expect(run(h)).resolves.toMatchObject({ end: 'guard-changed', commit: sha('b') });
    expect(h.source.checks).toHaveBeenCalledTimes(1);
  });

  it('starts no fix run on another commit, a dirty tree or a lost workspace', async () => {
    const world = (): World => ({ checks: { [sha('a')]: [FAIL] } });
    const other = harness(world());
    other.state.local = sha('d');
    await expect(run(other)).resolves.toMatchObject({ end: 'not-checked-out', attempts: 0 });
    const dirty = harness(world());
    dirty.state.clean = false;
    await expect(run(dirty)).resolves.toMatchObject({ end: 'uncommitted-changes' });
    const lost = harness(world());
    lost.canFix.mockReturnValue(false);
    await expect(run(lost)).resolves.toMatchObject({ end: 'not-ready' });
    for (const h of [other, dirty, lost]) expect(h.fix).not.toHaveBeenCalled();
  });

  it('reports nothing about a commit the branch has left', async () => {
    const h = harness({ checks: { [sha('a')]: [PASS] } });
    h.source.head.mockResolvedValueOnce({ branch: 'feat/x', commit: sha('a'), open: true });
    h.state.remote = sha('e');
    await expect(run(h)).resolves.toMatchObject({ end: 'head-moved' });
  });

  it('refuses a closed pull request before reading its checks', async () => {
    const h = harness({ checks: {} });
    h.state.open = false;
    await expect(run(h)).resolves.toMatchObject({ end: 'not-open' });
    expect(h.source.checks).not.toHaveBeenCalled();
  });

  it('gives up when no check ever appears', async () => {
    const h = harness({ checks: { [sha('a')]: [NONE] } });
    await expect(run(h)).resolves.toMatchObject({ end: 'no-checks' });
    expect(h.source.checks).toHaveBeenCalledTimes(6);
  });

  it('survives one read error and ends on repeated ones', async () => {
    const once = harness({ checks: { [sha('a')]: [new Error('502'), PASS] } });
    await expect(run(once)).resolves.toMatchObject({ end: 'passed' });
    const always = harness({ checks: { [sha('a')]: [new Error('401')] } });
    await expect(run(always)).resolves.toMatchObject({ end: 'errored', error: new Error('401') });
  });

  it('stops while a fix run is going, and aborts that run', async () => {
    const h = harness({ checks: { [sha('a')]: [FAIL] } });
    const stop = new AbortController();
    h.fix.mockImplementation(async (_prompt, signal) => {
      stop.abort();
      expect(signal.aborted).toBe(true);
    });
    await expect(h.service.run(request, stop.signal)).resolves.toMatchObject({
      end: 'stopped',
      attempts: 1,
    });
  });

  it('ends at the total time limit', async () => {
    const h = harness({ checks: { [sha('a')]: [PENDING] } });
    h.source.checks.mockImplementation(async () => {
      h.deadline.fire?.();
      return PENDING;
    });
    await expect(run(h)).resolves.toMatchObject({ end: 'time-limit' });
  });

  it('does nothing when it was already stopped', async () => {
    const h = harness({ checks: {} });
    await expect(h.service.run(request, AbortSignal.abort())).resolves.toEqual({
      end: 'stopped',
      attempts: 0,
    });
    expect(h.source.head).not.toHaveBeenCalled();
  });
});
