/** What the history check reads of one stored message. */
export interface OutsideAnswerRow {
  readonly id?: string;
  readonly role: string;
  readonly metadata?: unknown;
}

/** `unknown`: the history could not be read, so ask for this run only. */
export type OutsideHistory = boolean | 'unknown';

export type ReadOutsideHistory = (
  threadId: string,
  signal?: AbortSignal,
) => Promise<OutsideHistory>;
