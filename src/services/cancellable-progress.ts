import * as vscode from 'vscode';

/** Runs work under a notification with a Cancel button. Undefined when the user cancelled. */
export async function withCancellableProgress<T>(
  title: string,
  work: (signal: AbortSignal, report: (message: string) => void) => Promise<T>,
): Promise<T | undefined> {
  return vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    async (progress, token) => {
      const abort = new AbortController();
      const cancelled = token.onCancellationRequested(() => {
        abort.abort();
      });
      if (token.isCancellationRequested) abort.abort();
      try {
        const result = await work(abort.signal, (message) => {
          progress.report({ message });
        });
        return abort.signal.aborted ? undefined : result;
      } catch (error: unknown) {
        if (abort.signal.aborted) return undefined;
        throw error;
      } finally {
        cancelled.dispose();
      }
    },
  );
}
