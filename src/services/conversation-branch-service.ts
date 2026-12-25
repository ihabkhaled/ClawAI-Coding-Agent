import * as vscode from 'vscode';

import { branchThread, fetchThreadLineage } from '../backend/thread-branch-client';
import { chronological, messagePreview } from '../core/conversation-rewind';
import { webText } from '../core/web-text';

import type { ConversationLink, ConversationLinksMessage } from '../core/conversation-branch.types';
import type { FeatureHost } from './feature-host.types';

type BranchHost = Pick<FeatureHost, 'backend' | 'chatView' | 'state'>;

export const CONVERSATION_BRANCH_EXTRA_ID = 'conversation-branch';

function titleOf(title: string | null | undefined): string {
  const trimmed = title?.trim() ?? '';
  return trimmed === '' ? vscode.l10n.t('Untitled conversation') : trimmed;
}

/** Branches keep the name of their original, so the time is what tells them apart. */
function linkOf(entry: { id: string; title: string | null; createdAt: string }): ConversationLink {
  const at = new Date(entry.createdAt);
  const when = Number.isNaN(at.getTime())
    ? ''
    : ` · ${at.toLocaleString(vscode.env.language, { dateStyle: 'medium', timeStyle: 'short' })}`;
  return { threadId: entry.id, label: `${titleOf(entry.title)}${when}` };
}

export class ConversationBranchService {
  /** Branches being made, so a double click makes one. */
  private readonly pending = new Set<string>();
  /** The conversations a panel was shown links to; it can open no others. */
  private readonly linked = new Map<string, string>();

  constructor(private readonly host: BranchHost) {}

  /** Makes the branch, opens it, and tells every open panel to look at its links again. */
  async branch(threadId: string, messageId: string): Promise<void> {
    const key = `${threadId}\n${messageId}`;
    if (this.pending.has(key)) return;
    this.pending.add(key);
    try {
      const account = this.accountId();
      const branch = await branchThread(this.host.backend().remoteRequest, threadId, messageId);
      // Another account must not be shown a panel of this one.
      if (this.accountId() !== account) return;
      // A branch copies the history, web text included.
      if (webText.holds(threadId)) webText.mark(branch.id);
      await this.host.chatView.revealThread(branch.id, titleOf(branch.title));
      await this.host.chatView.postExtra(CONVERSATION_BRANCH_EXTRA_ID, {
        type: 'branched',
        threadId,
      });
    } finally {
      this.pending.delete(key);
    }
    void vscode.window.showInformationMessage(
      vscode.l10n.t(
        'New branch opened. The original conversation is unchanged. Both work on the same files.',
      ),
    );
  }

  async links(threadId: string): Promise<ConversationLinksMessage> {
    const lineage = await fetchThreadLineage(this.host.backend().remoteRequest, threadId);
    const parent = lineage.parent === null ? undefined : linkOf(lineage.parent);
    const branches = lineage.branches.map(linkOf);
    for (const entry of [
      ...(lineage.parent === null ? [] : [lineage.parent]),
      ...lineage.branches,
    ]) {
      this.linked.set(entry.id, titleOf(entry.title));
    }
    return {
      type: 'links',
      threadId,
      ...(parent === undefined ? {} : { parent }),
      parentDeleted: lineage.parentDeleted,
      branches,
    };
  }

  async open(threadId: string): Promise<void> {
    const title = this.linked.get(threadId);
    if (title === undefined) {
      throw new Error(vscode.l10n.t('That ClawAI conversation is no longer available.'));
    }
    await this.host.chatView.revealThread(threadId, title);
  }

  /** From the palette: the conversation in front, and an answer picked from it. */
  async pick(): Promise<void> {
    const threadId = this.host.chatView.activeThreadId();
    if (threadId === undefined) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('Open a conversation to branch first.'),
      );
      return;
    }
    const answers = chronological(await this.host.backend().listMessages(threadId))
      .filter(({ content, role }) => role === 'ASSISTANT' && content.trim() !== '')
      .reverse();
    if (answers.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('This conversation has no answers to branch from.'),
      );
      return;
    }
    const picked = await vscode.window.showQuickPick(
      answers.map(({ content, id }) => ({ label: messagePreview(content), messageId: id })),
      { title: vscode.l10n.t('Branch from which answer?') },
    );
    if (picked !== undefined) await this.branch(threadId, picked.messageId);
  }

  private accountId(): string | undefined {
    return this.host.state.snapshot.user?.id;
  }
}
