import { randomUUID } from 'node:crypto';

import type { UndoUnit } from '../core/change-order.types';
import type { FileTransactionService } from './file-transaction-service';
import type { RunChangeRecorder } from './run-change-recorder';

/**
 * Takes the given changes back through the ordinary file transaction.
 *
 * Every operation carries the hash of the file as it was just checked, so a
 * file that changes before the write refuses its whole transaction. One
 * transaction for each root: files in one folder are undone together or not at all.
 */
export async function undoUnits(
  units: readonly UndoUnit[],
  transactions: Pick<FileTransactionService, 'apply' | 'preview'>,
  recorder: Pick<RunChangeRecorder, 'ignore'>,
): Promise<{ undone: number; errors: unknown[] }> {
  const byRoot = new Map<string, UndoUnit[]>();
  for (const unit of units) {
    if (unit.operations.length === 0) continue;
    byRoot.set(unit.rootKey, [...(byRoot.get(unit.rootKey) ?? []), unit]);
  }
  const errors: unknown[] = [];
  let undone = 0;
  for (const group of byRoot.values()) {
    try {
      const preview = await transactions.preview({
        transactionId: `review-undo:${randomUUID()}`,
        summary: 'Undo changes from the ClawAI change review',
        operations: group.flatMap(({ operations }) => operations),
      });
      recorder.ignore(preview);
      await transactions.apply(preview);
      undone += group.length;
    } catch (error: unknown) {
      errors.push(error);
    }
  }
  return { undone, errors };
}
