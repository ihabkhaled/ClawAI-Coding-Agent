import * as vscode from 'vscode';

import { conversationExcerpt } from '../core/conversation-excerpt';
import { EXCERPT_READ_MESSAGES } from '../core/conversation-excerpt.constants';
import { renderSideAnswer, sideQuestionPrompt } from '../core/side-question';

import type { ConversationExcerpt } from '../core/conversation-excerpt.types';
import type { SideQuestionBackground, SideQuestionDependencies } from './side-question.types';

/** Never rejects: a conversation that cannot be read must not lose the typed question. */
async function readBackground(
  dependencies: SideQuestionDependencies,
  threadId: string | undefined,
): Promise<SideQuestionBackground> {
  if (threadId === undefined) return { unreadable: false };
  try {
    const messages = await dependencies.listMessages(threadId, EXCERPT_READ_MESSAGES);
    const excerpt = conversationExcerpt(messages);
    return excerpt === undefined ? { unreadable: false } : { excerpt, unreadable: false };
  } catch {
    return { unreadable: true };
  }
}

/** The user sees how much would be sent before anything is. Undefined when they backed out. */
async function chooseBackground(excerpt: ConversationExcerpt): Promise<boolean | undefined> {
  const picked = await vscode.window.showQuickPick(
    [
      {
        label: vscode.l10n.t('Include this conversation'),
        detail: vscode.l10n.t(
          '{0} messages, {1} characters, known secrets masked. Nothing is added to the conversation.',
          String(excerpt.messages.length),
          String(excerpt.characters),
        ),
        include: true,
      },
      { label: vscode.l10n.t('Ask without this conversation'), detail: '', include: false },
    ],
    {
      placeHolder: vscode.l10n.t('Choose what this question may use'),
      ignoreFocusOut: true,
    },
  );
  return picked?.include;
}

/**
 * Asks something without adding it to the conversation.
 *
 * The question goes to a thread of its own, created archived so it never
 * appears in the history list, and the answer opens as a read-only document
 * rather than a message. A side question that landed in the transcript would
 * change what the agent carries forward, which is the one thing the user was
 * avoiding by asking it this way.
 *
 * The open conversation can travel along as a short, redacted excerpt. It is
 * read from the server and quoted in the side thread; nothing is written back,
 * and the question does not wait behind a running agent.
 */
export async function askSideQuestion(dependencies: SideQuestionDependencies): Promise<void> {
  const threadId = dependencies.activeThreadId();
  // Read while the user types, from the conversation that was open when they asked.
  const reading = readBackground(dependencies, threadId);
  const typed = await vscode.window.showInputBox({
    title: vscode.l10n.t('Ask a side question'),
    prompt:
      threadId === undefined
        ? vscode.l10n.t('Answered outside the conversation, without its context.')
        : vscode.l10n.t('Answered outside the conversation. Next, choose whether to include it.'),
  });
  const question = typed?.trim() ?? '';
  if (question.length === 0) return;
  const { excerpt, unreadable } = await reading;
  const include = excerpt === undefined ? false : await chooseBackground(excerpt);
  if (include === undefined) return;
  if (unreadable) {
    // Not awaited: the notice resolves only when the user closes it.
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'ClawAI could not read this conversation, so the question is asked without it.',
      ),
    );
  }
  const prompt = sideQuestionPrompt(question, include ? excerpt : undefined);
  const content = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Asking…') },
    async () => dependencies.ask(await dependencies.scratchThreadId(), prompt),
  );
  await dependencies.openAnswer(renderSideAnswer({ question, content }));
}
