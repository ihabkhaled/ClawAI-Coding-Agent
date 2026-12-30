import type { z } from 'zod';

export type FileRequester = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method: 'POST' | 'DELETE';
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
) => Promise<T>;

/** Waits between attempts at one piece; tests replace it. */
export type FileRetryWait = (ms: number, signal?: AbortSignal) => Promise<void>;
