import { rename, rm, writeFile } from 'node:fs/promises';

import { RENAME_BACKOFF_MS, RENAME_MAX_ATTEMPTS } from '../core/cross-window-mailbox.constants';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Replaces `target` with `body` through `temporary`, so a reader never sees half a file.
 *
 * The rename is retried a bounded number of times, because Windows refuses it
 * while another process holds the target for an instant (an editor, a scanner, a
 * second window). When every attempt fails the temporary file is removed and the
 * last error is thrown, so a failed write leaves nothing behind. `temporary` must
 * not exist; it is created with `wx`, which also refuses to follow a planted link.
 */
export async function replaceFileAtomically(
  temporary: string,
  target: string,
  body: string,
  mode?: number,
): Promise<void> {
  await writeFile(temporary, body, {
    encoding: 'utf8',
    flag: 'wx',
    ...(mode === undefined ? {} : { mode }),
  });
  let failure: unknown;
  for (let attempt = 1; attempt <= RENAME_MAX_ATTEMPTS; attempt += 1) {
    try {
      await rename(temporary, target);
      return;
    } catch (error: unknown) {
      failure = error;
      if (attempt < RENAME_MAX_ATTEMPTS) await delay(RENAME_BACKOFF_MS * attempt);
    }
  }
  await rm(temporary, { force: true });
  throw failure instanceof Error ? failure : new Error(String(failure));
}
