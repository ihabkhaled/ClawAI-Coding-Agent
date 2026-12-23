import { z } from 'zod';

import type { BrowserEvidenceStore } from './browser-evidence-store';

/**
 * Browser files that were already on this computer when expiry arrived. They
 * were kept for ever before, so an update never deletes them on its own: the
 * user is asked once, and until they answer nothing older than the first sight
 * of this version is removed.
 */
export const BROWSER_EVIDENCE_OLD_FILES_KEY = 'clawAI.browserEvidence.oldFiles';

const oldFilesSchema = z
  .object({
    startedAt: z.number().int().nonnegative(),
    choice: z.enum(['keep', 'delete', 'pending']),
  })
  .strict();

export type BrowserEvidenceOldFiles = z.infer<typeof oldFilesSchema>;

export interface BrowserEvidenceOldFilesMemory {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

export type BrowserEvidenceOldFilesAnswer = 'keep' | 'delete' | undefined;

export interface BrowserEvidenceOldFilesOptions {
  readonly memory: BrowserEvidenceOldFilesMemory;
  readonly store: BrowserEvidenceStore;
  /** Shows the question; undefined means the user closed it without answering. */
  readonly ask: () => PromiseLike<BrowserEvidenceOldFilesAnswer>;
  readonly now?: () => number;
}

/** What the user decided, or undefined while it has not been looked at yet. */
export function readOldFiles(
  memory: BrowserEvidenceOldFilesMemory,
): BrowserEvidenceOldFiles | undefined {
  const parsed = oldFilesSchema.safeParse(memory.get(BROWSER_EVIDENCE_OLD_FILES_KEY));
  return parsed.success ? parsed.data : undefined;
}

/**
 * Folders last written before this time stay, unless the user chose "delete".
 * Before the first look at the folder nothing is old enough to remove.
 */
export function protectOldFilesUntil(memory: BrowserEvidenceOldFilesMemory): number | undefined {
  const state = readOldFiles(memory);
  if (state === undefined) return Number.MAX_SAFE_INTEGER;
  return state.choice === 'delete' ? undefined : state.startedAt;
}

/**
 * Looks once at what is already there. With nothing old there is nothing to
 * ask. With old files the question is shown, and closing it without an answer
 * means "ask again next time, delete nothing".
 */
export async function settleOldFiles(options: BrowserEvidenceOldFilesOptions): Promise<void> {
  const { memory, store } = options;
  const saved = readOldFiles(memory);
  if (saved !== undefined && saved.choice !== 'pending') return;
  const startedAt = saved?.startedAt ?? (options.now ?? Date.now)();
  const hasOldFiles = saved !== undefined || (await store.otherFolders()).length > 0;
  if (!hasOldFiles) {
    await memory.update(BROWSER_EVIDENCE_OLD_FILES_KEY, { startedAt, choice: 'keep' });
    return;
  }
  if (saved === undefined) {
    await memory.update(BROWSER_EVIDENCE_OLD_FILES_KEY, { startedAt, choice: 'pending' });
  }
  const answer = await options.ask();
  if (answer !== undefined) {
    await memory.update(BROWSER_EVIDENCE_OLD_FILES_KEY, { startedAt, choice: answer });
  }
}
