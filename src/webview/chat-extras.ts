import { z } from 'zod';

import { answerAttachmentsExtra } from './extras/answer-attachments-extra';
import { answerRichExtra } from './extras/answer-rich-extra';
import { browserEvidenceExtra } from './extras/browser-evidence-extra';
import { chatNavigationExtra } from './extras/chat-navigation-extra';
import { composerBarExtra } from './extras/composer-bar-extra';
import { contextMeterExtra } from './extras/context-meter-extra';
import { conversationBranchExtra } from './extras/conversation-branch-extra';
import { editorReadersExtra } from './extras/editor-readers-extra';
import { goalModeExtra } from './extras/goal-mode-extra';
import { hunkReviewExtra } from './extras/hunk-review-extra';
import { modelTeamExtra } from './extras/model-team-extra';
import { nextPromptExtra } from './extras/next-prompt-extra';
import { panelPagesExtra } from './extras/panel-pages-extra';
import { pickersExtra } from './extras/pickers-extra';
import { planChecklistExtra } from './extras/plan-checklist-extra';
import { promptImproverExtra } from './extras/prompt-improver-extra';
import { slashCommandsExtra } from './extras/slash-commands-extra';
import { toolDetailExtra } from './extras/tool-detail-extra';
import { toolLiveExtra } from './extras/tool-live-extra';
import { toolTimelineExtra } from './extras/tool-timeline-extra';
import { turnSummaryExtra } from './extras/turn-summary-extra';

import type { ExtensionSnapshot } from '../core/extension-state';
import type { ChatExtra, ChatExtraHandler, ChatExtraReply } from './chat-extras.types';
import type { ChatMarkupTranslator } from './chat-markup.types';

/** Every extra the panel loads, in the order it is drawn. */
export const CHAT_EXTRAS: readonly ChatExtra[] = [
  answerRichExtra,
  answerAttachmentsExtra,
  contextMeterExtra,
  goalModeExtra,
  browserEvidenceExtra,
  hunkReviewExtra,
  modelTeamExtra,
  promptImproverExtra,
  chatNavigationExtra,
  nextPromptExtra,
  conversationBranchExtra,
  editorReadersExtra,
  slashCommandsExtra,
  toolTimelineExtra,
  toolDetailExtra,
  toolLiveExtra,
  pickersExtra,
  turnSummaryExtra,
  planChecklistExtra,
  composerBarExtra,
  panelPagesExtra,
];

const extraMessageSchema = z
  .object({ type: z.literal('extra'), extra: z.string().max(40), payload: z.unknown() })
  .strict();

export function renderExtrasMarkup(translated: ChatMarkupTranslator): string {
  return CHAT_EXTRAS.map((extra) => extra.markup?.(translated) ?? '').join('');
}

/** The messages a state change pushes to the panel, one per extra that has something to say. */
export function extraStateMessages(snapshot: ExtensionSnapshot): readonly unknown[] {
  return CHAT_EXTRAS.flatMap((extra) => {
    const payload = extra.payload?.(snapshot);
    return payload === undefined ? [] : [{ type: 'extra', extra: extra.id, payload }];
  });
}

/**
 * What each extra was last told, so a state change that did not touch an extra's
 * payload does not post it again. The state publishes on every streamed event; the
 * panel would otherwise be sent every extra's message a few times a second.
 * A panel that opens later is sent everything by `postStateTo`, not by this.
 */
export class ExtraStateDiff {
  private readonly sent = new Map<string, string>();

  /** The messages whose payload differs from the one last passed through here. */
  changed(messages: readonly unknown[]): readonly unknown[] {
    return messages.filter((message) => {
      const { extra, payload } = message as { extra: string; payload: unknown };
      const text = JSON.stringify(payload);
      if (this.sent.get(extra) === text) return false;
      this.sent.set(extra, text);
      return true;
    });
  }
}

/** Routes an extra's message to the feature that registered for it. */
export class ChatExtraRouter {
  private readonly handlers = new Map<string, ChatExtraHandler>();
  private readonly unhandledIds = new Set<string>();
  private reportUnhandled: ((id: string) => void) | undefined;

  /** One feature answers one extra: a second registration is a mistake, not a replacement. */
  on(id: string, handler: ChatExtraHandler): { dispose(): void } {
    if (this.handlers.has(id)) throw new Error(`Two features answer the panel extra "${id}".`);
    this.handlers.set(id, handler);
    return {
      dispose: () => {
        if (this.handlers.get(id) === handler) this.handlers.delete(id);
      },
    };
  }

  /** Hears, once per extra, a message that nothing answers: a feature that never registered. */
  onUnhandled(listener: (id: string) => void): void {
    this.reportUnhandled = listener;
  }

  /** False when the message is not an extra's, so the caller goes on parsing it. */
  async handle(
    message: unknown,
    sessionId: string,
    post: (message: unknown) => Thenable<unknown>,
  ): Promise<boolean> {
    const parsed = extraMessageSchema.safeParse(message);
    if (!parsed.success) return false;
    const { extra, payload } = parsed.data;
    const panel: ChatExtraReply = {
      sessionId,
      reply: async (answer) => {
        await post({ type: 'extra', extra, payload: answer });
      },
    };
    const handler = this.handlers.get(extra);
    if (handler === undefined) {
      if (!this.unhandledIds.has(extra)) {
        this.unhandledIds.add(extra);
        this.reportUnhandled?.(extra);
      }
      return true;
    }
    await handler(payload, panel);
    return true;
  }
}
