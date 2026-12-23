import { contentHash } from '../core/file-transaction';

import type { AfterEditTarget, WrittenFile } from '../core/after-edit-checks.types';
import type { FileTransactionOperation } from '../core/file-transaction';
import type { AfterEditPort } from './after-edit-service.types';
import type { FileTransactionAdapter, FileTransactionPreview } from './file-transaction-service';

/** The file an operation writes text to. Moves, copies and binary files have none. */
function writtenTarget(
  operation: FileTransactionOperation,
  adapter: FileTransactionAdapter,
): AfterEditTarget | undefined {
  if (operation.kind !== 'create' && operation.kind !== 'update' && operation.kind !== 'patch') {
    return undefined;
  }
  try {
    const root = adapter.rootUri?.(operation.rootKey).toString();
    if (root === undefined) return undefined;
    return { root, path: operation.path, created: operation.kind === 'create' };
  } catch {
    // A root that is not approved is refused by the transaction itself, with its own message.
    return undefined;
  }
}

export function writtenTargets(
  operations: readonly FileTransactionOperation[],
  adapter: FileTransactionAdapter,
): AfterEditTarget[] {
  return operations.flatMap((operation) => writtenTarget(operation, adapter) ?? []);
}

/**
 * Formats what a transaction wrote, and returns the transaction as it now is on disk.
 *
 * The before-state is untouched, so one undo still restores the exact original.
 * The hashes are the final ones, so the agent's next patch is not refused.
 */
export async function formatTransaction(
  preview: FileTransactionPreview,
  adapter: FileTransactionAdapter,
  aftercare: AfterEditPort,
  signal: AbortSignal,
): Promise<{ readonly preview: FileTransactionPreview; readonly formatted: readonly string[] }> {
  const indexes: number[] = [];
  const files: WrittenFile[] = [];
  for (const [index, item] of preview.prepared.entries()) {
    const target = writtenTarget(item.operation, adapter);
    if (target === undefined || item.afterText === undefined) continue;
    indexes.push(index);
    files.push({ ...target, text: item.afterText });
  }
  const texts = new Map(
    [...(await aftercare.format(files, signal))].flatMap(([position, text]) => {
      const index = indexes[position];
      return index === undefined ? [] : [[index, text] as const];
    }),
  );
  if (texts.size === 0) return { preview, formatted: [] };
  return {
    preview: {
      ...preview,
      prepared: preview.prepared.map((item, index) => {
        const text = texts.get(index);
        return text === undefined
          ? item
          : { ...item, afterText: text, afterBytes: new TextEncoder().encode(text) };
      }),
      touched: preview.touched.map((file, index) => {
        const text = texts.get(index);
        return text === undefined ? file : { ...file, afterHash: contentHash(text) };
      }),
    },
    formatted: preview.touched.flatMap((file, index) => (texts.has(index) ? [file.path] : [])),
  };
}
