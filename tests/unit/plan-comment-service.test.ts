import { describe, expect, it, vi } from 'vitest';

import { PlanCommentService } from '../../src/services/plan-comment-service';

import type { PlanComment } from '../../src/core/plan-comment.types';
import type { PlanAnswer } from '../../src/services/plan-comment-service.types';

const PLAN = '# Plan\n1. Add the route\n2. Test it';
const REVISED = '# Plan\n1. Reuse the route\n2. Test it';
const remark: PlanComment = { startLine: 1, endLine: 1, text: 'Reuse the route' };

interface World {
  account: string | undefined;
  thread: string | undefined;
  answer: PlanAnswer | undefined;
  comments: PlanComment[];
  locks: boolean;
  releases: boolean;
}

function harness() {
  const order: string[] = [];
  const world: World = {
    account: 'user-1',
    thread: 'thread-1',
    answer: { messageId: 'm1', text: PLAN },
    comments: [],
    locks: true,
    releases: true,
  };
  const documents = {
    show: vi.fn(async (_text: string) => undefined),
    update: vi.fn((_text: string) => undefined),
    comments: () => world.comments,
    clearComments: vi.fn(() => {
      world.comments = [];
    }),
  };
  const conversation = {
    accountId: () => world.account,
    activeThreadId: () => world.thread,
    newestAnswer: vi.fn(async (_thread: string) => world.answer),
    run: vi.fn(async (_thread: string, _request: string, _prompt: string): Promise<void> => {
      order.push('run');
    }),
    cancel: vi.fn(async (_request: string): Promise<void> => {
      order.push('cancel');
    }),
  };
  const lock = {
    lock: vi.fn(async () => {
      order.push('lock');
      return world.locks;
    }),
    release: vi.fn(async () => {
      order.push('release');
      return world.releases;
    }),
  };
  const service = new PlanCommentService(documents, conversation, lock);
  const revision = (): string => service.line(0)?.revision ?? 'none';
  return { conversation, documents, lock, order, revision, service, world };
}

/** Starts an approved run that stays open until `finish` is called. */
async function executing(parts: ReturnType<typeof harness>) {
  const pending: (() => void)[] = [];
  parts.conversation.run.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        pending.push(resolve);
      }),
  );
  await parts.service.review();
  const run = parts.service.approve(parts.revision());
  await vi.waitFor(() => {
    expect(parts.conversation.run).toHaveBeenCalledTimes(1);
  });
  parts.order.length = 0;
  const finish = (): void => {
    for (const resolve of pending) resolve();
  };
  return { finish, run };
}

describe('opening a plan', () => {
  it('locks the agent before the newest answer is shown', async () => {
    const parts = harness();
    await expect(parts.service.review()).resolves.toBe('opened');
    expect(parts.order).toEqual(['lock']);
    expect(parts.documents.show).toHaveBeenCalledWith(PLAN);
  });

  it('says what is missing', async () => {
    const parts = harness();
    parts.world.answer = undefined;
    await expect(parts.service.review()).resolves.toBe('no-plan');
    parts.world.thread = undefined;
    await expect(parts.service.review()).resolves.toBe('no-conversation');
    expect(parts.lock.lock).not.toHaveBeenCalled();
  });

  it('opens nothing when the agent could not be made read-only', async () => {
    const parts = harness();
    parts.world.locks = false;
    await expect(parts.service.review()).resolves.toBe('not-locked');
    expect(parts.documents.show).not.toHaveBeenCalled();
    expect(parts.service.approvable()).toEqual({ ok: false, outcome: 'no-review' });
  });

  it('brings the same plan back with its comments and edits', async () => {
    const parts = harness();
    await parts.service.review();
    await parts.service.editLine(parts.revision(), 2, '2. Test it twice');
    parts.world.comments = [remark];
    await expect(parts.service.review()).resolves.toBe('opened');
    expect(parts.documents.show).toHaveBeenLastCalledWith(
      '# Plan\n1. Add the route\n2. Test it twice',
    );
    expect(parts.world.comments).toEqual([remark]);
  });
});

describe('sending comments', () => {
  it('sends the words and shows the revision, without approving it', async () => {
    const parts = harness();
    await parts.service.review();
    parts.world.comments = [remark];
    parts.conversation.run.mockImplementationOnce(async () => {
      parts.world.answer = { messageId: 'm2', text: REVISED };
    });

    await expect(parts.service.sendComments()).resolves.toBe('revised');

    const call = parts.conversation.run.mock.calls[0];
    expect(call?.[0]).toBe('thread-1');
    expect(call?.[2]).toContain('1. Line 2: Reuse the route');
    expect(parts.documents.show).toHaveBeenLastCalledWith(REVISED);
    expect(parts.world.comments).toEqual([]);
    expect(parts.lock.release).not.toHaveBeenCalled();
  });

  it('sends an edit on its own, and refuses to send nothing', async () => {
    const parts = harness();
    await parts.service.review();
    await expect(parts.service.sendComments()).resolves.toBe('nothing-to-send');
    await parts.service.editLine(parts.revision(), 1, '1. Reuse the route');
    await expect(parts.service.sendComments()).resolves.toBe('no-new-plan');
    expect(parts.conversation.run.mock.calls[0]?.[2]).toContain('2| 1. Reuse the route');
  });

  it('keeps the comments when the run produced no new answer', async () => {
    const parts = harness();
    await parts.service.review();
    parts.world.comments = [remark];
    await expect(parts.service.sendComments()).resolves.toBe('no-new-plan');
    expect(parts.world.comments).toEqual([remark]);
  });

  it('sends nothing when the lock does not close', async () => {
    const parts = harness();
    await parts.service.review();
    parts.world.comments = [remark];
    parts.world.locks = false;
    await expect(parts.service.sendComments()).resolves.toBe('not-locked');
    expect(parts.conversation.run).not.toHaveBeenCalled();
  });

  it('refuses every other step while the model is revising', async () => {
    const parts = harness();
    await parts.service.review();
    parts.world.comments = [remark];
    const revision = parts.revision();
    const sending = parts.service.sendComments();
    await expect(parts.service.sendComments()).resolves.toBe('busy');
    await sending;

    const pending: (() => void)[] = [];
    parts.conversation.run.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
    );
    const held = parts.service.sendComments();
    await vi.waitFor(() => {
      expect(pending).toHaveLength(1);
    });
    await expect(parts.service.editLine(revision, 1, 'x')).resolves.toBe('busy');
    expect(parts.service.commentRefusal(remark)).toBe('busy');
    expect(parts.service.approvable()).toEqual({ ok: false, outcome: 'busy' });
    for (const resolve of pending) resolve();
    await held;
  });
});

describe('approving', () => {
  it('releases the lock and carries out exactly the approved text', async () => {
    const parts = harness();
    await parts.service.review();
    await parts.service.editLine(parts.revision(), 2, '2. Test it twice');
    parts.order.length = 0;
    await expect(parts.service.approve(parts.revision())).resolves.toBe('executed');
    expect(parts.order).toEqual(['release', 'run']);
    expect(parts.conversation.run.mock.calls[0]?.[2]).toContain('2. Test it twice');
  });

  it('refuses a stale revision and unsent comments, with the lock still closed', async () => {
    const parts = harness();
    await parts.service.review();
    const shown = parts.revision();
    await parts.service.editLine(shown, 1, 'changed');
    await expect(parts.service.approve(shown)).resolves.toBe('edit-stale-revision');
    parts.world.comments = [remark];
    await expect(parts.service.approve(parts.revision())).resolves.toBe('unsent-comments');
    expect(parts.lock.release).not.toHaveBeenCalled();
  });

  it('starts nothing when the agent stays read-only', async () => {
    const parts = harness();
    await parts.service.review();
    parts.world.releases = false;
    await expect(parts.service.approve(parts.revision())).resolves.toBe('still-read-only');
    expect(parts.order.at(-1)).toBe('lock');
    expect(parts.conversation.run).not.toHaveBeenCalled();
  });

  it('closes the lock again when the run could not start', async () => {
    const parts = harness();
    await parts.service.review();
    parts.conversation.run.mockRejectedValueOnce(new Error('offline'));
    await expect(parts.service.approve(parts.revision())).rejects.toThrow('offline');
    expect(parts.order.at(-1)).toBe('lock');
  });

  it('stops the work and removes the approval when the approved plan is edited', async () => {
    const parts = harness();
    const { finish, run } = await executing(parts);
    const request = parts.conversation.run.mock.calls[0]?.[1];

    await expect(parts.service.editLine(parts.revision(), 1, 'changed')).resolves.toBe(
      'approval-revoked',
    );

    expect(parts.order).toEqual(['lock', 'cancel']);
    expect(parts.conversation.cancel).toHaveBeenCalledWith(request);
    finish();
    await run;
  });

  it('stops the work even when the lock fails to close', async () => {
    const parts = harness();
    const { finish, run } = await executing(parts);
    parts.lock.lock.mockRejectedValueOnce(new Error('settings are read-only'));
    await expect(parts.service.editLine(parts.revision(), 1, 'changed')).rejects.toThrow(
      'settings are read-only',
    );
    expect(parts.conversation.cancel).toHaveBeenCalledTimes(1);
    finish();
    await run;
  });

  it('does not open another plan or approve twice while the work runs', async () => {
    const parts = harness();
    const { finish, run } = await executing(parts);
    await expect(parts.service.review()).resolves.toBe('busy');
    await expect(parts.service.approve(parts.revision())).resolves.toBe('busy');
    finish();
    await expect(run).resolves.toBe('executed');
  });
});

describe('another account', () => {
  it('drops the review, so one person cannot approve or read the plan of another', async () => {
    const parts = harness();
    await parts.service.review();
    const revision = parts.revision();
    parts.world.account = 'user-2';
    await expect(parts.service.approve(revision)).resolves.toBe('no-review');
    expect(parts.service.line(0)).toBeUndefined();
    expect(parts.documents.update).toHaveBeenLastCalledWith('');
  });
});
