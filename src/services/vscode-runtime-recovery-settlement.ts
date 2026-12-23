import { ORPHAN_RUN_CANCEL_WAIT_MS } from './vscode-runtime-recovery.constants';

import type {
  OrphanRun,
  OrphanRunTransport,
  RecoveryLogger,
} from './vscode-runtime-recovery.types';

/**
 * Ends a server run this window can no longer follow, and forgets its binding.
 *
 * Best effort on both steps: a server that cannot be reached ends the run at its
 * own lease, and recovery must finish either way. Never throws.
 */
export async function settleOrphanRun(
  transport: OrphanRunTransport,
  run: OrphanRun,
  logger: RecoveryLogger,
): Promise<void> {
  const { runId } = run.journal;
  // Another account's session must not touch this run.
  const accountChanged = run.reasons.includes('account');
  // Only drift, and the user may sign back in: keep the binding, as nothing was lost.
  if (accountChanged && !run.interrupted) return;
  if (!accountChanged) {
    try {
      await withinCancelWait(transport.cancel(runId));
    } catch (error: unknown) {
      logger.warn('Runtime startup recovery could not cancel the orphan run', {
        runId,
        error: String(error),
      });
    }
  }
  try {
    await transport.release(runId);
  } catch (error: unknown) {
    logger.warn('Runtime startup recovery could not release the run binding', {
      runId,
      error: String(error),
    });
  }
}

async function withinCancelWait(cancelled: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The server did not answer in time'));
    }, ORPHAN_RUN_CANCEL_WAIT_MS);
  });
  try {
    await Promise.race([cancelled, expired]);
  } finally {
    clearTimeout(timer);
  }
}
