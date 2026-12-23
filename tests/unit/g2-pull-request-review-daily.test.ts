import { describe, expect, it, vi } from 'vitest';

import { DailyAllowance } from '../../src/services/daily-allowance';
import { PullRequestReviewService } from '../../src/services/pull-request-review-service';

import type { GhRunner } from '../../src/sdk/pr-tool.types';
import type { PullRequestReviewDependencies } from '../../src/services/pull-request-review-service.types';

const COMMIT = 'a'.repeat(40);
const DIFF = 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const a = 1 / 0;';
const NOON = new Date(2026, 11, 23, 12, 0, 0);
const NEXT_DAY = new Date(2026, 11, 24, 9, 0, 0);

const row = (number: number) => ({
  number,
  title: `PR ${String(number)}`,
  headRefOid: COMMIT,
  isDraft: false,
});

/** One "session": a new service over the same stored records and the same stored daily count. */
function session(options: {
  requested: object[];
  limit: number;
  store: Map<string, unknown>;
  records: { value: unknown };
  now: Date;
}) {
  const answer = (stdout: string) =>
    Promise.resolve({ exitCode: 0, stdout, stderr: '', timedOut: false, aborted: false });
  const gh: GhRunner = (args) => {
    if (args[1] === 'list') {
      return answer(JSON.stringify(args.includes('review-requested:@me') ? options.requested : []));
    }
    if (args[1] === 'diff') return answer(DIFF);
    return answer(
      JSON.stringify({ number: 1, title: 'Add', url: '', state: 'OPEN', headRefOid: COMMIT }),
    );
  };
  const timers: { callback: () => void; delay: number }[] = [];
  const ask = vi.fn(() => Promise.resolve('[]'));
  const notify = { offer: vi.fn(), finished: vi.fn(), stopped: vi.fn() };
  const dependencies: PullRequestReviewDependencies = {
    workspace: () => ({ key: 'folder', path: '/work' }),
    settings: () => ({ enabled: true, autoStart: true, intervalMs: 600_000 }),
    epoch: () => '1:1',
    gh,
    models: { ask },
    findings: { record: vi.fn(), discard: vi.fn() },
    records: {
      read: () => options.records.value,
      write: (records) => {
        options.records.value = records;
        return Promise.resolve();
      },
    },
    automaticAllowance: new DailyAllowance(
      {
        get: (key) => options.store.get(key),
        update: (key, value) => {
          options.store.set(key, value);
          return Promise.resolve();
        },
      },
      'k',
      () => options.limit,
      () => options.now,
    ),
    timers: {
      set: (callback, delay) => {
        const entry = { callback, delay };
        timers.push(entry);
        return entry;
      },
      clear: () => undefined,
    },
    isExcluded: () => () => false,
    nonce: () => 'NONCE',
    log: vi.fn(),
    notify,
  };
  const service = new PullRequestReviewService(dependencies);
  const fire = async (): Promise<void> => {
    timers.shift()?.callback();
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  return { service, ask, notify, fire };
}

describe('automatic pull request reviews are capped per day, not per reload', () => {
  it('offers instead of starting once today is used up, even in a fresh session', async () => {
    const store = new Map<string, unknown>();
    const records = { value: undefined as unknown };
    const first = session({ requested: [row(1)], limit: 1, store, records, now: NOON });
    first.service.start();
    await first.fire();
    expect(first.ask).toHaveBeenCalledTimes(1);

    // The editor is reloaded: a new service, the same stored count.
    const second = session({ requested: [row(2)], limit: 1, store, records, now: NOON });
    second.service.start();
    await second.fire();

    expect(second.ask).not.toHaveBeenCalled();
    expect(second.notify.offer).toHaveBeenCalledWith([expect.objectContaining({ number: 2 })]);
  });

  it('starts again the next day', async () => {
    const store = new Map<string, unknown>();
    const records = { value: undefined as unknown };
    const today = session({ requested: [row(1)], limit: 1, store, records, now: NOON });
    today.service.start();
    await today.fire();

    const tomorrow = session({ requested: [row(3)], limit: 1, store, records, now: NEXT_DAY });
    tomorrow.service.start();
    await tomorrow.fire();

    expect(tomorrow.ask).toHaveBeenCalledTimes(1);
  });
});
