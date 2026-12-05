import * as vscode from 'vscode';

import { locateCommentAnchor } from '../core/plan-comment';

import type { PlanCommentDraft } from '../core/plan-comment.types';
import type { PlanDocumentHandle, PlanDocumentPort } from '../services/plan-comment-service.types';

const COMMENT_CONTROLLER_ID = 'clawai.planComment';
const PLAN_DOCUMENT_LANGUAGE = 'markdown';

interface OpenPlanDocument extends PlanDocumentHandle {
  readonly document: vscode.TextDocument;
  readonly controller: vscode.CommentController;
  readonly threads: vscode.CommentThread[];
}

function isOpenPlanDocument(handle: PlanDocumentHandle): handle is OpenPlanDocument {
  return 'document' in handle && 'threads' in handle;
}

function commentText(body: string | vscode.MarkdownString): string {
  return typeof body === 'string' ? body : body.value;
}

/**
 * Opens a plan as an editable Markdown document with a VS Code comment
 * controller attached, so the user can comment on a line or edit a step
 * directly — modeled on `VscodeWorkspaceEditAdapter`, the wrapper this
 * mirrors for file edits.
 *
 * Registering the commands that let the editor's native "reply" and
 * "resolve" UI reach `addReply` is composition-root work
 * (`src/extension.ts`'s `vscode.commands.registerCommand` calls plus the
 * matching `package.json` contribution points), which is out of scope for
 * this change; see `wiringNeeded`.
 */
export class VscodePlanDocumentAdapter implements PlanDocumentPort {
  async open(markdown: string): Promise<PlanDocumentHandle> {
    const document = await vscode.workspace.openTextDocument({
      language: PLAN_DOCUMENT_LANGUAGE,
      content: markdown,
    });
    await vscode.window.showTextDocument(document, { preview: false });
    const controller = vscode.comments.createCommentController(
      COMMENT_CONTROLLER_ID,
      vscode.l10n.t('ClawAI plan review'),
    );
    const threads: vscode.CommentThread[] = [];
    controller.commentingRangeProvider = {
      provideCommentingRanges: (candidate) =>
        candidate.uri.toString() === document.uri.toString()
          ? [new vscode.Range(0, 0, candidate.lineCount - 1, 0)]
          : [],
    };
    const handle: OpenPlanDocument = {
      document,
      controller,
      threads,
      dispose: () => {
        controller.dispose();
      },
    };
    return handle;
  }

  /** Records the user's reply as a comment, kept until the document closes. */
  addReply(handle: PlanDocumentHandle, reply: vscode.CommentReply): void {
    if (!isOpenPlanDocument(handle)) throw new Error('Unknown plan document handle');
    const { thread } = reply;
    thread.comments = [
      ...thread.comments,
      {
        body: reply.text,
        mode: vscode.CommentMode.Preview,
        author: { name: vscode.l10n.t('You') },
      },
    ];
    handle.threads.push(thread);
  }

  readEditedText(handle: PlanDocumentHandle): string {
    if (!isOpenPlanDocument(handle)) throw new Error('Unknown plan document handle');
    return handle.document.getText();
  }

  readComments(handle: PlanDocumentHandle): readonly PlanCommentDraft[] {
    if (!isOpenPlanDocument(handle)) throw new Error('Unknown plan document handle');
    const markdown = handle.document.getText();
    return handle.threads.flatMap((thread) => {
      const anchorLine = thread.range?.start.line ?? 0;
      return thread.comments.map((comment) => ({
        anchor: locateCommentAnchor(markdown, anchorLine),
        text: commentText(comment.body),
      }));
    });
  }
}
