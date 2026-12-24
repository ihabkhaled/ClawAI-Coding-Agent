import { MAX_FILES_PER_TRANSACTION } from './vscode-filesystem-mutation.constants';

import type { FileTransaction } from '../core/file-transaction';

/**
 * Counts the operations BEFORE the schema runs, so a model that sent too many
 * (or none) hears the real limit instead of a per-operation Zod failure.
 */
export function assertOperationCount(candidate: unknown): void {
  if (typeof candidate !== 'object' || candidate === null) return;
  const operations = (candidate as { operations?: unknown }).operations;
  if (!Array.isArray(operations)) return;
  if (operations.length > MAX_FILES_PER_TRANSACTION)
    throw new Error(
      `Filesystem mutation may change at most ${String(MAX_FILES_PER_TRANSACTION)} files per call, ` +
        `got ${String(operations.length)}. Split it into several calls.`,
    );
}

/**
 * A whole-file replacement needs the state the model read. Checked on the raw
 * candidate (a null or missing beforeHash), before anything touches the disk,
 * so it holds in every scope that reaches this executor, sub-agents included.
 */
export function assertUpdatesCarryReadHash(candidate: unknown): void {
  if (typeof candidate !== 'object' || candidate === null) return;
  const operations = (candidate as { operations?: unknown }).operations;
  if (!Array.isArray(operations)) return;
  for (const item of operations as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { kind, path, beforeHash } = item as Record<string, unknown>;
    if (kind === 'update' && (beforeHash === null || beforeHash === undefined))
      throw new Error(
        `Refused to replace the whole file ${typeof path === 'string' ? path : '(no path)'} ` +
          'without its read state: read the file first and send its beforeHash.',
      );
  }
}

/** Every operation must be the envelope's kind, so the call's risk class stays truthful. */
export function assertAllOperationsMatch(transaction: FileTransaction, operation: string): void {
  for (const [index, step] of transaction.operations.entries()) {
    if (step.kind !== operation)
      throw new Error(
        `Filesystem mutation operation "${operation}" must match transaction.operations[${String(index)}].kind "${step.kind}"; ` +
          'send one kind per call.',
      );
  }
}

function touched(step: FileTransaction['operations'][number]): string[] {
  const paths = [step.path];
  if ('destination' in step) paths.push(step.destination);
  return paths.map((path) => path.replaceAll('\\', '/').toLowerCase());
}

/** No two operations may touch one path (or a destination), case-insensitively. */
export function assertNoDuplicatePaths(transaction: FileTransaction): void {
  const seen = new Set<string>();
  for (const step of transaction.operations) {
    const own = new Set(touched(step));
    for (const path of own) {
      if (seen.has(path))
        throw new Error(`Filesystem mutation touches the path "${path}" more than once.`);
    }
    for (const path of own) seen.add(path);
  }
}
