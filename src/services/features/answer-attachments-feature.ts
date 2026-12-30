import { z } from 'zod';

import { answerAttachments, answerFileIdSchema, liveAnswerId } from '../../core/answer-attachments';
import {
  ANSWER_ATTACHMENTS_EXTRA_ID,
  ANSWER_ATTACHMENTS_MESSAGES,
} from '../../core/answer-attachments.constants';
import { ANSWER_RICH_MAX_ANSWER_LENGTH } from '../../core/answer-rich-view.constants';
import { openAnswerFile } from '../answer-file-open';

import type { RegisterFeature } from '../feature-host.types';

const listSchema = z
  .object({
    threadId: answerFileIdSchema,
    answer: z.string().max(ANSWER_RICH_MAX_ANSWER_LENGTH).optional(),
  })
  .strict();

const fileSchema = z
  .object({
    action: z.enum(['open', 'save']),
    kind: z.enum(['audio', 'file', 'image', 'video']),
    id: answerFileIdSchema,
  })
  .strict();

/**
 * The sources and files the server stored beside the answers of a conversation. The panel names the
 * conversation; the host reads it with the person's own sign-in and sends back only those two lists.
 */
export const registerAnswerAttachments: RegisterFeature = (host) => [
  host.chatView.extras.on(ANSWER_ATTACHMENTS_EXTRA_ID, async (payload, panel) => {
    const file = fileSchema.safeParse(payload);
    if (file.success) {
      const { action, ...wanted } = file.data;
      await openAnswerFile(host.backend(), action, wanted);
      return;
    }
    const request = listSchema.safeParse(payload);
    if (!request.success) return;
    const { threadId, answer } = request.data;
    // A conversation that cannot be read adds nothing under its answers.
    const messages = await host
      .backend()
      .listMessages(threadId, ANSWER_ATTACHMENTS_MESSAGES)
      .catch(() => []);
    const live = answer === undefined ? undefined : liveAnswerId(messages, answer);
    await panel.reply({
      entries: answerAttachments(messages),
      ...(live === undefined ? {} : { live }),
    });
  }),
];
