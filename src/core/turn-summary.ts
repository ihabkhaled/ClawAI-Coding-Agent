import { stateText } from './change-order-review';

import type { ChangeReview } from './change-order.types';
import type { TurnSummary, TurnSummaryFile } from './turn-summary.types';

/** Lines added and removed, not counting lines that only moved. */
export function lineStats(before: string, after: string): { added: number; removed: number } {
  const counts = new Map<string, number>();
  const count = (text: string, step: number): void => {
    if (text === '') return;
    // The final newline ends the last line; it is not one more line.
    for (const line of text.replace(/\r?\n$/u, '').split(/\r?\n/u)) {
      counts.set(line, (counts.get(line) ?? 0) + step);
    }
  };
  count(before, -1);
  count(after, 1);
  let added = 0;
  let removed = 0;
  for (const difference of counts.values()) {
    if (difference > 0) added += difference;
    else removed -= difference;
  }
  return { added, removed };
}

/** Every changed file of the run, in the order of the review, with its line counts. */
export function turnSummary(review: ChangeReview): TurnSummary {
  let totalAdded = 0;
  let totalRemoved = 0;
  const files = review.units.map(({ id, path }): TurnSummaryFile => {
    const rows = review.rows.filter((row) => row.id === id);
    if (rows.length === 0) return { path };
    let added = 0;
    let removed = 0;
    for (const row of rows) {
      const stats = lineStats(stateText(row.before), stateText(row.after));
      added += stats.added;
      removed += stats.removed;
    }
    totalAdded += added;
    totalRemoved += removed;
    return { path, added, removed };
  });
  return { files, added: totalAdded, removed: totalRemoved };
}
