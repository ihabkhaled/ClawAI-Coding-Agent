import { describeRejectedChanges } from '../core/edit-review';

import type { ReviewChange } from '../core/edit-hunks.types';

const MAX_THREADS = 50;

/**
 * What the model still has to be told about its last edit, per thread: the
 * changes the reviewer refused, and what the editor or the formatter made of it.
 *
 * An edit plan ends its run, so the outcome of the review travels with the next
 * message of the same thread. Without it the model believes its whole proposal
 * is in the files.
 */
export class RejectedChangeNotes {
  private readonly notes = new Map<string, string>();

  record(
    threadId: string | undefined,
    rejected: readonly ReviewChange[] | undefined,
    afterEdit?: string,
  ): void {
    const parts = [
      ...(rejected === undefined || rejected.length === 0
        ? []
        : [describeRejectedChanges(rejected)]),
      ...(afterEdit === undefined ? [] : [afterEdit]),
    ];
    if (threadId === undefined || parts.length === 0) return;
    const note = parts.join('\n\n');
    this.notes.delete(threadId);
    this.notes.set(threadId, note);
    const oldest = this.notes.keys().next().value;
    if (this.notes.size > MAX_THREADS && oldest !== undefined) this.notes.delete(oldest);
  }

  /** Sends the content with the note before it, and keeps the note until a send succeeds. */
  async tell<T>(
    threadId: string | undefined,
    content: string,
    send: (content: string) => Promise<T>,
  ): Promise<T> {
    const note = threadId === undefined ? undefined : this.notes.get(threadId);
    if (threadId === undefined || note === undefined) return send(content);
    const answer = await send(`${note}\n\n${content}`);
    if (this.notes.get(threadId) === note) this.notes.delete(threadId);
    return answer;
  }
}
