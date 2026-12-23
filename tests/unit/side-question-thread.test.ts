import { describe, expect, it, vi } from 'vitest';

import { SIDE_QUESTION_THREAD_TITLE } from '../../src/core/side-question';
import { SideQuestionThread } from '../../src/services/side-question-thread';

function backend() {
  const createThread = vi.fn(async () => ({ id: 'thread-side' }));
  const updateThread = vi.fn(async () => ({ id: 'thread-side' }));
  return { createThread, updateThread };
}

describe('SideQuestionThread', () => {
  it('creates the thread with a name a user would recognise', async () => {
    const client = backend();

    await new SideQuestionThread(() => client as never).open();

    expect(client.createThread).toHaveBeenCalledWith(
      expect.objectContaining({ title: SIDE_QUESTION_THREAD_TITLE }),
    );
  });

  it('archives it immediately, before it can appear in history', async () => {
    const client = backend();

    await expect(new SideQuestionThread(() => client as never).open()).resolves.toBe('thread-side');

    expect(client.updateThread).toHaveBeenCalledWith('thread-side', { isArchived: true });
  });

  it('opens one per question, so an excerpt never reaches a later question', async () => {
    const client = backend();
    const subject = new SideQuestionThread(() => client as never);

    await subject.open();
    await subject.open();

    expect(client.createThread).toHaveBeenCalledTimes(2);
  });

  it('uses the account signed in now, for both calls', async () => {
    const first = backend();
    const second = backend();
    const clients = [first, second];
    const subject = new SideQuestionThread(() => clients.shift() as never);

    await subject.open();
    await subject.open();

    expect(first.updateThread).toHaveBeenCalledTimes(1);
    expect(second.updateThread).toHaveBeenCalledTimes(1);
  });
});
