import { describe, expect, it, vi } from 'vitest';

import { splitReviewChanges } from '../../src/core/edit-review';
import { RejectedChangeNotes } from '../../src/services/rejected-change-notes';

const rejected = splitReviewChanges([{ path: 'a.ts', before: 'a\n', after: 'b\n' }]);

describe('RejectedChangeNotes', () => {
  it('tells the thread once, in front of its next message', async () => {
    const notes = new RejectedChangeNotes();
    notes.record('thread-1', rejected);
    const send = vi.fn(async (content: string) => content);

    await notes.tell('thread-2', 'other', send);
    await notes.tell('thread-1', 'next', send);
    await notes.tell('thread-1', 'later', send);

    expect(send.mock.calls[0]?.[0]).toBe('other');
    expect(send.mock.calls[1]?.[0]).toMatch(/<rejected-changes>[\s\S]*a\.ts[\s\S]*next$/u);
    expect(send.mock.calls[2]?.[0]).toBe('later');
  });

  it('keeps the note when the send failed', async () => {
    const notes = new RejectedChangeNotes();
    notes.record('thread-1', rejected);
    await expect(
      notes.tell('thread-1', 'next', async () => {
        throw new Error('offline');
      }),
    ).rejects.toThrow('offline');
    const send = vi.fn(async (content: string) => content);
    await notes.tell('thread-1', 'again', send);
    expect(send.mock.calls[0]?.[0]).toContain('<rejected-changes>');
  });

  it('tells what the editor made of the edit, with or without a rejection', async () => {
    const notes = new RejectedChangeNotes();
    const send = async (content: string) => content;
    notes.record('thread-1', undefined, 'About your previous edit');
    await expect(notes.tell('thread-1', 'next', send)).resolves.toBe(
      'About your previous edit\n\nnext',
    );
    notes.record('thread-1', rejected, 'About your previous edit');
    await expect(notes.tell('thread-1', 'next', send)).resolves.toMatch(
      /<\/rejected-changes>\n\nAbout your previous edit\n\nnext$/u,
    );
  });

  it('has nothing to say without a thread or a rejection', async () => {
    const notes = new RejectedChangeNotes();
    notes.record(undefined, rejected);
    notes.record('thread-1', []);
    notes.record('thread-1', undefined);
    await expect(notes.tell('thread-1', 'next', async (content) => content)).resolves.toBe('next');
  });
});
