import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import { agentOperationErrorMessage } from '../../backend/backend-error-message';
import {
  buildPromptImprovementQuestion,
  readPromptImprovement,
  splitPromptDraft,
} from '../../core/prompt-improvement';
import { PROMPT_IMPROVER_TEXT_LIMIT } from '../../core/prompt-improvement.constants';
import { offerAccountAction } from '../command-failure-notice';

import type { PromptImprovement } from '../../core/prompt-improvement.types';
import type { ChatExtraReply } from '../../webview/chat-extras.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const EXTRA_ID = 'prompt-improver';

const messageSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('improve'),
      requestId: z.uuid(),
      draft: z.string().min(1).max(PROMPT_IMPROVER_TEXT_LIMIT),
    })
    .strict(),
  z.object({ type: z.literal('cancel'), requestId: z.uuid() }).strict(),
]);

type ImproveRequest = Extract<z.infer<typeof messageSchema>, { type: 'improve' }>;

/** The box keeps the user's own text, and the panel says why. */
function kept(message: string): Record<string, string> {
  return { type: 'kept', message };
}

function keptAsItWas(kind: Exclude<PromptImprovement['kind'], 'improved'>): string {
  if (kind === 'unchanged') {
    return vscode.l10n.t('Your message is already clear, so it was left as it is.');
  }
  return kind === 'altered'
    ? vscode.l10n.t(
        'The rewrite changed a file, link, command, piece of code or the language, so your message was left as it was.',
      )
    : vscode.l10n.t(
        'The model did not return a usable rewrite, so your message was left as it was.',
      );
}

/** Rewrites a draft on request. It answers the panel that asked and never sends the message. */
class PromptImprover implements vscode.Disposable {
  /** One question per panel; a newer one replaces it. */
  private readonly running = new Map<string, { requestId: string; stop: AbortController }>();

  constructor(private readonly host: FeatureHost) {}

  async handle(payload: unknown, panel: ChatExtraReply): Promise<void> {
    const parsed = messageSchema.safeParse(payload);
    if (!parsed.success) {
      this.host.logger.warn('The prompt improver ignored an invalid panel message.');
      return;
    }
    if (parsed.data.type === 'improve') {
      await this.improve(parsed.data, panel);
      return;
    }
    const current = this.running.get(panel.sessionId);
    if (current?.requestId === parsed.data.requestId) current.stop.abort();
  }

  dispose(): void {
    for (const { stop } of this.running.values()) stop.abort();
    this.running.clear();
  }

  private async improve(request: ImproveRequest, panel: ChatExtraReply): Promise<void> {
    this.running.get(panel.sessionId)?.stop.abort();
    const entry = { requestId: request.requestId, stop: new AbortController() };
    this.running.set(panel.sessionId, entry);
    try {
      const answer = await this.answer(request.draft, entry.stop.signal);
      if (!entry.stop.signal.aborted) {
        await panel.reply({ ...answer, requestId: request.requestId });
      }
    } finally {
      if (this.running.get(panel.sessionId) === entry) this.running.delete(panel.sessionId);
    }
  }

  private async answer(draftText: string, signal: AbortSignal): Promise<Record<string, string>> {
    if (!vscode.workspace.isTrusted) {
      return kept(vscode.l10n.t('Improving a prompt needs a trusted workspace.'));
    }
    const draft = splitPromptDraft(draftText);
    if (draft.body === '') {
      return kept(
        vscode.l10n.t('There are no words to rewrite yet. Add a few about what you want.'),
      );
    }
    const boundary = randomUUID();
    try {
      const reply = await this.host.models.ask(
        {
          title: vscode.l10n.t('Improve my prompt'),
          prompt: buildPromptImprovementQuestion(draft, boundary),
        },
        signal,
      );
      const result = readPromptImprovement(draft, reply, boundary);
      return result.kind === 'improved'
        ? { type: 'improved', text: result.text }
        : kept(keptAsItWas(result.kind));
    } catch (error: unknown) {
      // A stop is what the user asked for, so nothing is offered or reported.
      if (!signal.aborted) offerAccountAction(error);
      return kept(agentOperationErrorMessage(error));
    }
  }
}

export const registerPromptImprover: RegisterFeature = (host) => {
  const improver = new PromptImprover(host);
  return [
    host.chatView.extras.on(EXTRA_ID, (payload, panel) => improver.handle(payload, panel)),
    improver,
  ];
};
