import { INLINE_CACHE_AGE_MS, INLINE_CACHE_ENTRIES } from './inline-completion.constants';

import type { InlineCompletionCacheKey, InlineCompletionWindow } from './inline-completion.types';

interface CachedAnswer extends InlineCompletionCacheKey {
  readonly text: string;
  readonly at: number;
}

/** What is left of an answer at the new cursor, or undefined when it no longer fits. */
function remaining(entry: CachedAnswer, window: InlineCompletionWindow): string | undefined {
  const typed = window.offset - entry.window.offset;
  if (typed < 0 || (typed > 0 && typed >= entry.text.length)) return undefined;
  if (entry.window.after !== window.after) return undefined;
  const expected = entry.window.before + entry.text.slice(0, typed);
  // The two windows may start on different lines; what they share must be equal.
  const shared = Math.min(expected.length, window.before.length);
  return expected.slice(expected.length - shared) ===
    window.before.slice(window.before.length - shared)
    ? entry.text.slice(typed)
    : undefined;
}

/**
 * Recent answers, in memory only.
 *
 * Typing the suggested text itself is a hit, so following a suggestion by hand
 * does not spend a request per key. "Nothing to add" is remembered too.
 */
export class InlineCompletionCache {
  private entries: readonly CachedAnswer[] = [];

  find(key: InlineCompletionCacheKey, now: number): string | undefined {
    for (const entry of this.entries) {
      if (now - entry.at > INLINE_CACHE_AGE_MS) continue;
      if (entry.document !== key.document || entry.modelKey !== key.modelKey) continue;
      const text = remaining(entry, key.window);
      if (text !== undefined) return text;
    }
    return undefined;
  }

  remember(key: InlineCompletionCacheKey, text: string, now: number): void {
    this.entries = [{ ...key, text, at: now }, ...this.entries].slice(0, INLINE_CACHE_ENTRIES);
  }

  clear(): void {
    this.entries = [];
  }
}
