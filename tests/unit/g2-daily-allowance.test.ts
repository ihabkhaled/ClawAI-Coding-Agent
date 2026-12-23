import { describe, expect, it, vi } from 'vitest';

import { AutoReviewer } from '../../src/core/auto-review';
import { remainingToday, takeFromDay } from '../../src/core/daily-allowance';
import { DailyAllowance } from '../../src/services/daily-allowance';

import type { AutoReviewCandidate } from '../../src/core/auto-review.types';
import type { DailyAllowanceStore } from '../../src/services/daily-allowance';

const NOON = new Date(2026, 11, 23, 12, 0, 0);
const NEXT_DAY = new Date(2026, 11, 24, 0, 5, 0);

function memory(): DailyAllowanceStore & { readonly values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key) => values.get(key),
    update: (key, value) => {
      values.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('takeFromDay', () => {
  it('counts up to the limit and then refuses without changing the count', () => {
    const first = takeFromDay(undefined, NOON, 2);
    const second = takeFromDay(first.next, NOON, 2);
    const third = takeFromDay(second.next, NOON, 2);

    expect([first.allowed, second.allowed, third.allowed]).toEqual([true, true, false]);
    expect(third.next).toEqual(second.next);
    expect(remainingToday(second.next, NOON, 2)).toBe(0);
  });

  it('starts again the next day, and treats a damaged value as no use', () => {
    const used = takeFromDay(undefined, NOON, 1).next;

    expect(takeFromDay(used, NEXT_DAY, 1).allowed).toBe(true);
    expect(takeFromDay('garbage', NOON, 1).allowed).toBe(true);
  });

  it('allows nothing when the limit is zero or negative', () => {
    expect(takeFromDay(undefined, NOON, 0).allowed).toBe(false);
    expect(takeFromDay(undefined, NOON, -3).allowed).toBe(false);
  });
});

describe('DailyAllowance', () => {
  it('keeps the count in the store, so a reload does not reset it', () => {
    const store = memory();
    const first = new DailyAllowance(
      store,
      'k',
      () => 2,
      () => NOON,
    );
    expect(first.take()).toBe(true);

    const afterReload = new DailyAllowance(
      store,
      'k',
      () => 2,
      () => NOON,
    );
    expect(afterReload.take()).toBe(true);
    expect(afterReload.take()).toBe(false);
    expect(afterReload.remaining()).toBe(0);
  });

  it('follows a limit the user lowers', () => {
    let limit = 5;
    const allowance = new DailyAllowance(
      memory(),
      'k',
      () => limit,
      () => NOON,
    );
    allowance.take();
    limit = 1;

    expect(allowance.take()).toBe(false);
  });
});

function candidate(): AutoReviewCandidate {
  return {
    code: 'EXPLICIT_APPROVAL_REQUIRED',
    personRequired: false,
    toolName: 'workspace.files',
    operation: 'create',
    arguments: {
      transaction: {
        transactionId: 'transaction-1',
        summary: 'Write a file',
        operations: [
          {
            kind: 'create',
            rootKey: 'workspace-1',
            path: 'src/a.ts',
            content: 'export const a = 1;',
            beforeHash: null,
          },
        ],
      },
    },
    request: {
      runId: 'runtime:g2',
      invocationHash: `sha256:${'a'.repeat(64)}`,
      mode: 'ASK',
      risk: 'R1',
      effect: 'workspace-write',
      scope: {
        accountId: 'account:test',
        backendOrigin: 'https://claw.local',
        workspaceId: 'workspace:test',
        targetId: 'target:workspace',
        root: 'D:/workspace',
      },
      workspaceTrusted: true,
      userPresent: true,
      reversible: true,
      subject: { tool: 'workspace.files', operation: 'create', paths: ['src/a.ts'], domains: [] },
    },
  };
}

describe('reviewed auto mode stops asking the model when today is used up', () => {
  it('leaves the call to the person and sends no question', async () => {
    const allowance = new DailyAllowance(
      memory(),
      'k',
      () => 1,
      () => NOON,
    );
    const ask = vi.fn((prompt: string) => {
      const id = /<<<CALL ([a-f0-9]{24})/u.exec(prompt)?.[1] ?? '';
      return Promise.resolve(JSON.stringify({ id, verdict: 'approve', reason: 'ordinary' }));
    });
    const reviewer = new AutoReviewer({
      modelKey: () => 'OPENAI:reviewer',
      ask,
      onRecord: () => undefined,
      mayAsk: () => allowance.take(),
    });

    expect(await reviewer.review(candidate())).toEqual({ kind: 'approved' });
    const second = await reviewer.review(candidate());

    expect(second).toEqual({ kind: 'ask', cause: 'daily-limit', reviewed: false });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('does not use the allowance for a call the rails refuse before any question', async () => {
    const mayAsk = vi.fn(() => true);
    const reviewer = new AutoReviewer({
      modelKey: () => undefined,
      ask: () => Promise.resolve(''),
      onRecord: () => undefined,
      mayAsk,
    });

    expect(await reviewer.review(candidate())).toMatchObject({ kind: 'ask', cause: 'off' });
    expect(mayAsk).not.toHaveBeenCalled();
  });
});
