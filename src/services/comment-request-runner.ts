import * as vscode from 'vscode';
import { z } from 'zod';

import {
  commentChangePrompt,
  commentExcerpt,
  commentQuestionPrompt,
  visibleCommentText,
} from '../core/comment-request';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import { withFailureNotice } from './command-failure-notice';
import { COMMENT_REQUEST_CONFIRMED_KEY } from './comment-request-runner.constants';

import type { CommentRequestTarget } from '../core/comment-request.types';
import type { SavedCommentRequests } from './comment-request-watcher.types';
import type { FeatureHost } from './feature-host.types';

type RunnerHost = Pick<FeatureHost, 'configuration' | 'context' | 'coordinator' | 'workspaceScope'>;

const foldersSchema = z.array(z.string());

/** Turns the comments of one save into runs, after asking where asking is due. */
export class CommentRequestRunner {
  constructor(
    private readonly host: RunnerHost,
    /** The user's setting and workspace trust; read again after every question. */
    private readonly active: () => boolean,
  ) {}

  async handle(saved: SavedCommentRequests): Promise<void> {
    await withFailureNotice(async () => {
      const { workspaceScope } = this.host;
      if (!this.active() || !workspaceScope.owns(saved.uri)) return;
      const path = workspaceScope.relativePath(saved.uri);
      if (!isSafeRelativeWorkspacePath(path)) return;
      const folder = workspaceScope.selectedFolder().uri.toString();
      for (const request of saved.requests) {
        const target = { path, request };
        if (!(await this.confirmed(folder, target)) || !this.active()) continue;
        // Not awaited: it ends with the run, and the next comment must reach the queue now.
        void withFailureNotice(() => this.start(target, saved.text));
      }
    });
  }

  private confirmedFolders(): string[] {
    const stored = foldersSchema.safeParse(
      this.host.context.workspaceState.get(COMMENT_REQUEST_CONFIRMED_KEY),
    );
    return stored.success ? stored.data : [];
  }

  /** Asks the first time in a folder, and whenever the comment is not all the user's own typing. */
  private async confirmed(folder: string, target: CommentRequestTarget): Promise<boolean> {
    const known = this.confirmedFolders().includes(folder);
    if (known && target.request.typedThroughout) return true;
    const reason = known
      ? vscode.l10n.t('You did not type all of this comment. Read it before you start.')
      : vscode.l10n.t(
          'This is the first request from a comment in this folder. After this, comments you type yourself start without asking. Your usual approvals still apply.',
        );
    const start = vscode.l10n.t('Start');
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t('Start ClawAI from this code comment?'),
      {
        modal: true,
        detail: `${target.path}:${String(target.request.line)}\n\n${visibleCommentText(target.request.text)}\n\n${reason}`,
      },
      start,
    );
    if (choice !== start) return false;
    if (!known) {
      await this.host.context.workspaceState.update(COMMENT_REQUEST_CONFIRMED_KEY, [
        ...this.confirmedFolders(),
        folder,
      ]);
    }
    return true;
  }

  /**
   * `AI!` is an ordinary agent run with the user's own approvals. `AI?` is a chat
   * turn, which has no way to change a file. No context mode is used: the others
   * attach files named in the prompt, and a comment must not choose those.
   */
  private async start(target: CommentRequestTarget, text: string): Promise<void> {
    const { coordinator, configuration } = this.host;
    const sessionId = await coordinator.openChat();
    const session = sessionId === undefined ? {} : { sessionId };
    if (target.request.kind === 'change') {
      const content = commentChangePrompt(target);
      await coordinator.runAgent({ content, contextMode: 'none', ...session });
      return;
    }
    const excerpt = commentExcerpt(text, target, configuration.read().exclude);
    const content = commentQuestionPrompt(target, excerpt);
    await coordinator.send({ content, contextMode: 'none', ...session });
  }
}
