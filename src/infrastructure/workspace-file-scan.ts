/**
 * Bounded listing and reading for the workspace search.
 *
 * On a slow disk (a large project, a virus scanner on every read) one file took about 0.12 s, and files were read
 * one after another with no time limit: a search over thousands of files ran into the five-minute tool limit and the
 * run looked stuck. Files are now read side by side, and the scan ends in time with what it has.
 */
import * as vscode from 'vscode';

import {
  WORKSPACE_SCAN_EXCLUDE_GLOB,
  WORKSPACE_SCAN_TIME_LIMIT_MS,
  workspaceScanTooSlowMessage,
  WORKSPACE_SEARCH_READ_CONCURRENCY,
} from './workspace-scan.constants';

const EXPIRED = Symbol('expired');

/** `work`, or `EXPIRED` at `deadlineAt`. Rejects when `signal` aborts, even if `work` never settles. */
async function untilDeadline<T>(
  work: PromiseLike<T>,
  deadlineAt: number,
  signal: AbortSignal | undefined,
): Promise<T | typeof EXPIRED> {
  signal?.throwIfAborted();
  let timer: NodeJS.Timeout | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<typeof EXPIRED>((resolve, reject) => {
        timer = setTimeout(
          () => {
            resolve(EXPIRED);
          },
          Math.max(0, deadlineAt - Date.now()),
        );
        onAbort = () => {
          reject(signal?.reason instanceof Error ? signal.reason : new Error('Aborted'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort !== undefined) signal?.removeEventListener('abort', onAbort);
  }
}

/** Lists files and stops the editor's own search when the time is up or the call is cancelled. */
export async function findFilesWithin(
  pattern: vscode.RelativePattern,
  maxResults: number,
  deadlineAt: number,
  signal?: AbortSignal,
  timeLimitMs: number = WORKSPACE_SCAN_TIME_LIMIT_MS,
): Promise<vscode.Uri[]> {
  const cancellation = new vscode.CancellationTokenSource();
  try {
    const found = await untilDeadline(
      vscode.workspace.findFiles(
        pattern,
        WORKSPACE_SCAN_EXCLUDE_GLOB,
        maxResults,
        cancellation.token,
      ),
      deadlineAt,
      signal,
    );
    if (found === EXPIRED) throw new Error(workspaceScanTooSlowMessage(timeLimitMs / 1_000));
    return found;
  } finally {
    cancellation.cancel();
    cancellation.dispose();
  }
}

async function readOrSkip(uri: vscode.Uri): Promise<Uint8Array | undefined> {
  try {
    return await vscode.workspace.fs.readFile(uri);
  } catch {
    return undefined;
  }
}

/**
 * Reads `files` in order, several at a time, handing each to `visit` until it answers false.
 * Answers true when the time ran out before every file was read.
 */
export async function readFilesWithin(
  files: readonly vscode.Uri[],
  deadlineAt: number,
  signal: AbortSignal | undefined,
  visit: (uri: vscode.Uri, bytes: Uint8Array) => boolean,
): Promise<boolean> {
  for (let start = 0; start < files.length; start += WORKSPACE_SEARCH_READ_CONCURRENCY) {
    signal?.throwIfAborted();
    if (Date.now() >= deadlineAt) return true;
    const batch = files.slice(start, start + WORKSPACE_SEARCH_READ_CONCURRENCY);
    const reads = batch.map((uri) => untilDeadline(readOrSkip(uri), deadlineAt, signal));
    const contents = await Promise.all(reads);
    for (const [index, uri] of batch.entries()) {
      const bytes = contents[index];
      if (bytes === EXPIRED) return true;
      if (bytes !== undefined && !visit(uri, bytes)) return false;
    }
  }
  return false;
}
