import * as vscode from 'vscode';

import { completionText } from '../core/inline-completion-answer';
import { InlineCompletionBackoff } from '../core/inline-completion-budget';
import { InlineCompletionCache } from '../core/inline-completion-cache';
import { completionPrompt, completionWindow, holdsSecret } from '../core/inline-completion-window';
import { refusalCodeOf } from '../core/limit-refusal';

import { mayCompleteFile } from './inline-completion-file-guard';
import { INLINE_ANSWER_TIMEOUT_MS, INLINE_DEBOUNCE_MS } from './inline-completion.constants';

import type { InlineCompletionCacheKey } from '../core/inline-completion.types';
import type { InlineCompletionProviderParts } from './inline-completion.types';

interface Attempt {
  readonly key: InlineCompletionCacheKey;
  readonly text: string;
  readonly uri: vscode.Uri;
  readonly languageId: string;
}

/** Resolves true after the pause, or false as soon as the user types on. */
function rested(token: vscode.CancellationToken): Promise<boolean> {
  if (token.isCancellationRequested) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (value: boolean): void => {
      clearTimeout(timer);
      listener.dispose();
      resolve(value);
    };
    const timer = setTimeout(() => {
      finish(true);
    }, INLINE_DEBOUNCE_MS);
    const listener = token.onCancellationRequested(() => {
      finish(false);
    });
  });
}

/**
 * Offers a completion at the cursor. Registered only while the feature is on.
 *
 * The cheap checks run first and send nothing; the file is read for secrets,
 * ignore rules and links only once typing has rested and a request is due.
 */
export class InlineCompletionProvider
  implements vscode.InlineCompletionItemProvider, vscode.Disposable
{
  private readonly cache = new InlineCompletionCache();
  private readonly backoff = new InlineCompletionBackoff();
  private inFlight: AbortController | undefined;

  constructor(private readonly parts: InlineCompletionProviderParts) {}

  async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.InlineCompletionItem[]> {
    // With the suggestion list open, inline text must extend the selected entry.
    if (context.selectedCompletionInfo !== undefined || document.uri.scheme !== 'file') return [];
    const modelKey = this.parts.modelKey();
    if (modelKey === undefined) return [];
    const text = document.getText();
    const window = completionWindow(text, document.offsetAt(position));
    if (typeof window === 'string') return [];
    const attempt: Attempt = {
      key: { document: document.uri.toString(), modelKey, window },
      text,
      uri: document.uri,
      languageId: document.languageId,
    };
    const answer =
      this.cache.find(attempt.key, Date.now()) ?? (await this.afterRest(attempt, token));
    if (answer === undefined || answer.length === 0) return [];
    return [new vscode.InlineCompletionItem(answer, new vscode.Range(position, position))];
  }

  /** Stops the request in flight and forgets the code held in memory. */
  dispose(): void {
    this.inFlight?.abort();
    this.cache.clear();
  }

  private async afterRest(
    attempt: Attempt,
    token: vscode.CancellationToken,
  ): Promise<string | undefined> {
    if (!(await rested(token))) return undefined;
    if (this.inFlight !== undefined || this.backoff.waiting(Date.now())) return undefined;
    const controller = new AbortController();
    this.inFlight = controller;
    const listener = token.onCancellationRequested(() => {
      controller.abort();
    });
    try {
      return await this.request(attempt, controller.signal);
    } catch (error: unknown) {
      if (!controller.signal.aborted) this.failed(error);
      return undefined;
    } finally {
      listener.dispose();
      this.inFlight = undefined;
    }
  }

  private async request(attempt: Attempt, stopped: AbortSignal): Promise<string | undefined> {
    const { key, languageId } = attempt;
    if (!(await this.maySend(attempt))) return undefined;
    stopped.throwIfAborted();
    if (!(await this.parts.reserve())) return undefined;
    stopped.throwIfAborted();
    // Trust, zero retention, sign-in or the model may have changed while the file was checked.
    if (this.parts.modelKey() !== key.modelKey) return undefined;
    const answer = await this.parts.models.ask(
      {
        title: 'Inline completion',
        prompt: completionPrompt(languageId, key.window),
        modelKey: key.modelKey,
      },
      AbortSignal.any([stopped, AbortSignal.timeout(INLINE_ANSWER_TIMEOUT_MS)]),
    );
    stopped.throwIfAborted();
    this.backoff.reset();
    const text = completionText(answer, key.window, languageId);
    this.cache.remember(key, text, Date.now());
    return text;
  }

  private async maySend(attempt: Attempt): Promise<boolean> {
    const folder = vscode.workspace.getWorkspaceFolder(attempt.uri);
    if (folder === undefined || holdsSecret(attempt.text, attempt.key.window)) return false;
    return mayCompleteFile(folder.uri.fsPath, attempt.uri.fsPath, this.parts.excludes());
  }

  private failed(error: unknown): void {
    this.backoff.failed(Date.now());
    this.parts.log(
      `Inline completion failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    if (refusalCodeOf(error) !== undefined) this.parts.refused();
  }
}
