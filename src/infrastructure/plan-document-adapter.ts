import * as vscode from 'vscode';

import {
  PLAN_COMMENT_CONTROLLER_ID,
  PLAN_DOCUMENT_SCHEME,
} from './plan-document-adapter.constants';

import type { PlanComment } from '../core/plan-comment.types';
import type { PlanDocumentPort } from '../services/plan-comment-service.types';
import type { PendingPlanComment } from './plan-document-adapter.types';

function isPlanThread(value: unknown): value is vscode.CommentThread {
  return (
    typeof value === 'object' &&
    value !== null &&
    'comments' in value &&
    Array.isArray(value.comments) &&
    'uri' in value &&
    value.uri instanceof vscode.Uri &&
    value.uri.scheme === PLAN_DOCUMENT_SCHEME
  );
}

/** Commands can be called by anything in the editor, so the argument is checked. */
function isPlanReply(value: unknown): value is vscode.CommentReply {
  return (
    typeof value === 'object' &&
    value !== null &&
    'text' in value &&
    typeof value.text === 'string' &&
    'thread' in value &&
    isPlanThread(value.thread)
  );
}

function planComment(thread: vscode.CommentThread, text: string): PlanComment {
  return {
    startLine: thread.range?.start.line ?? 0,
    endLine: thread.range?.end.line ?? 0,
    text,
  };
}

/**
 * Shows the plan as a read-only Markdown document with comment threads.
 *
 * A content provider rather than an untitled file: the editor itself refuses
 * typing into it, so the only way to change a step is the edit command, which
 * is where an approval is revoked.
 */
export class VscodePlanDocumentAdapter
  implements PlanDocumentPort, vscode.TextDocumentContentProvider, vscode.Disposable
{
  private readonly uri = vscode.Uri.from({
    scheme: PLAN_DOCUMENT_SCHEME,
    path: '/ClawAI Plan.md',
  });
  private readonly changed = new vscode.EventEmitter<vscode.Uri>();
  private readonly controller: vscode.CommentController;
  private readonly registration: vscode.Disposable;
  private readonly threads = new Set<vscode.CommentThread>();
  private text = '';

  readonly onDidChange = this.changed.event;

  constructor() {
    this.registration = vscode.workspace.registerTextDocumentContentProvider(
      PLAN_DOCUMENT_SCHEME,
      this,
    );
    this.controller = vscode.comments.createCommentController(
      PLAN_COMMENT_CONTROLLER_ID,
      vscode.l10n.t('ClawAI plan review'),
    );
    this.controller.options = {
      prompt: vscode.l10n.t('Comment on this step'),
      placeHolder: vscode.l10n.t('What should change here?'),
    };
    this.controller.commentingRangeProvider = {
      provideCommentingRanges: (document) =>
        document.uri.scheme === PLAN_DOCUMENT_SCHEME
          ? [new vscode.Range(0, 0, Math.max(0, document.lineCount - 1), 0)]
          : [],
    };
  }

  provideTextDocumentContent(): string {
    return this.text;
  }

  async show(text: string): Promise<void> {
    this.update(text);
    const document = await vscode.workspace.openTextDocument(this.uri);
    await vscode.window.showTextDocument(document, { preview: false });
  }

  update(text: string): void {
    this.text = text;
    this.changed.fire(this.uri);
  }

  comments(): readonly PlanComment[] {
    return [...this.threads].flatMap((thread) =>
      thread.comments.map(({ body }) =>
        planComment(thread, typeof body === 'string' ? body : body.value),
      ),
    );
  }

  clearComments(): void {
    for (const thread of this.threads) thread.dispose();
    this.threads.clear();
  }

  /** What the user typed into a comment box on the plan; `undefined` for anything else. */
  readReply(value: unknown): PendingPlanComment | undefined {
    if (!isPlanReply(value)) return undefined;
    const { text, thread } = value;
    return {
      comment: planComment(thread, text),
      accept: () => {
        thread.comments = [
          ...thread.comments,
          {
            body: text,
            mode: vscode.CommentMode.Preview,
            author: { name: vscode.l10n.t('You') },
          },
        ];
        this.threads.add(thread);
      },
    };
  }

  removeThread(value: unknown): void {
    if (!isPlanThread(value)) return;
    this.threads.delete(value);
    value.dispose();
  }

  /** The line the cursor is on, when the plan is the document in front. */
  selectedLine(): number | undefined {
    const editor = vscode.window.activeTextEditor;
    return editor?.document.uri.scheme === PLAN_DOCUMENT_SCHEME
      ? editor.selection.active.line
      : undefined;
  }

  dispose(): void {
    this.clearComments();
    this.controller.dispose();
    this.registration.dispose();
    this.changed.dispose();
  }
}
