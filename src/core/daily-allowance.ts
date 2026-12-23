import { localDay, usageOn } from './inline-completion-budget';

import type { InlineCompletionUsage } from './inline-completion.types';

/** What taking one from a day's allowance did. `next` is what to store; it is unchanged when refused. */
export interface DailyTake {
  readonly allowed: boolean;
  readonly next: InlineCompletionUsage;
}

/**
 * Takes one use from today's allowance. A stored count from another day is
 * none, so the count starts again at the user's own midnight. A limit of zero
 * or less allows nothing.
 */
export function takeFromDay(stored: unknown, now: Date, limit: number): DailyTake {
  const usage = usageOn(stored, localDay(now));
  if (usage.count >= limit) return { allowed: false, next: usage };
  return { allowed: true, next: { day: usage.day, count: usage.count + 1 } };
}

/** How many uses are left today, never below zero. */
export function remainingToday(stored: unknown, now: Date, limit: number): number {
  return Math.max(0, limit - usageOn(stored, localDay(now)).count);
}
