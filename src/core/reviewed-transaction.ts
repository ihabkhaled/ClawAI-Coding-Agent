import type { FileTransaction, FileTransactionOperation } from './file-transaction';
import type { ReviewedContents } from './reviewed-transaction.types';

export function reviewedKey(rootKey: string, path: string): string {
  return `${rootKey}\0${path}`;
}

function settleOperation(
  operation: FileTransactionOperation,
  contents: ReviewedContents,
): FileTransactionOperation[] {
  const content = contents.get(reviewedKey(operation.rootKey, operation.path));
  if (content === undefined) return [operation];
  if (content === null) return [];
  const { rootKey, path } = operation;
  if (operation.kind === 'create' || operation.kind === 'update')
    return [{ ...operation, content }];
  // A corrected patch is written as the whole text, over the same reviewed starting state.
  if (operation.kind === 'patch') {
    return [{ kind: 'update', rootKey, path, beforeHash: operation.beforeHash, content }];
  }
  return [operation];
}

/**
 * The transaction with the reviewer's corrections and refusals in it. Only the
 * content changes: a path, a kind of change and the starting state stay as
 * they were approved, so a file that moved on since is still refused.
 */
export function settleTransaction(
  transaction: FileTransaction,
  contents: ReviewedContents | undefined,
): FileTransaction {
  if (contents === undefined) return transaction;
  return {
    ...transaction,
    operations: transaction.operations.flatMap((operation) => settleOperation(operation, contents)),
  };
}

/** What the model is told, so it does not write the refused text back. */
export function reviewerNote(contents: ReviewedContents): string {
  const paths = [...contents.keys()].map((key) => key.slice(key.indexOf('\0') + 1));
  return `The user changed or rejected parts of your edit before approving it: ${paths.join(', ')}. Read these files again before editing them, and do not restore what was rejected.`;
}
