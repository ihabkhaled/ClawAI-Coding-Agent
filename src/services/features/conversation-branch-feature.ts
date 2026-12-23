import * as vscode from 'vscode';

import { conversationBranchMessageSchema } from '../../core/conversation-branch';
import { withFailureNotice } from '../command-failure-notice';
import {
  CONVERSATION_BRANCH_EXTRA_ID,
  ConversationBranchService,
} from '../conversation-branch-service';

import type { ChatExtraReply } from '../../webview/chat-extras.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

async function replyWithLinks(
  host: FeatureHost,
  service: ConversationBranchService,
  threadId: string,
  panel: ChatExtraReply,
): Promise<void> {
  try {
    await panel.reply(await service.links(threadId));
  } catch (error: unknown) {
    // The links are an extra: a conversation opens normally without them.
    host.logger.warn('The links of a conversation could not be read.', error);
  }
}

export const registerConversationBranch: RegisterFeature = (host) => {
  const service = new ConversationBranchService(host);
  const handle = async (payload: unknown, panel: ChatExtraReply): Promise<void> => {
    const parsed = conversationBranchMessageSchema.safeParse(payload);
    if (!parsed.success) {
      throw new Error(vscode.l10n.t('The ClawAI view sent an invalid request.'));
    }
    const message = parsed.data;
    if (message.type === 'links') await replyWithLinks(host, service, message.threadId, panel);
    else if (message.type === 'open') await service.open(message.threadId);
    else await withFailureNotice(() => service.branch(message.threadId, message.messageId));
  };
  return [
    host.chatView.extras.on(CONVERSATION_BRANCH_EXTRA_ID, handle),
    vscode.commands.registerCommand('clawAI.branchConversation', () =>
      withFailureNotice(() => service.pick()),
    ),
  ];
};
