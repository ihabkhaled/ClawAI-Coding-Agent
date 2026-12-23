import { z } from 'zod';

import { INLINE_BACKOFF_FIRST_MS, INLINE_BACKOFF_LONGEST_MS } from './inline-completion.constants';

import type { InlineCompletionUsage } from './inline-completion.types';

const usageSchema = z.object({ day: z.string(), count: z.number().int().min(0) });

/** The user's own calendar day: a daily cap that resets at UTC midnight looks random. */
export function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${String(now.getFullYear())}-${month}-${String(now.getDate()).padStart(2, '0')}`;
}

/** What was already used on `day`; a stored value from another day counts as none. */
export function usageOn(stored: unknown, day: string): InlineCompletionUsage {
  const usage = usageSchema.safeParse(stored).data;
  return usage?.day === day ? usage : { day, count: 0 };
}

/** Waits longer after each failure in a row, so a broken server is not asked on every pause. */
export class InlineCompletionBackoff {
  private failures = 0;
  private retryAt = 0;

  waiting(now: number): boolean {
    return now < this.retryAt;
  }

  failed(now: number): void {
    const wait = INLINE_BACKOFF_FIRST_MS * 2 ** Math.min(this.failures, 10);
    this.failures += 1;
    this.retryAt = now + Math.min(wait, INLINE_BACKOFF_LONGEST_MS);
  }

  reset(): void {
    this.failures = 0;
    this.retryAt = 0;
  }
}
