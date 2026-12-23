import * as vscode from 'vscode';
import { z } from 'zod';

import { answerRichParts } from '../../core/answer-rich-view';
import {
  ANSWER_RICH_EXTRA_ID,
  ANSWER_RICH_MAX_ANSWER_LENGTH,
} from '../../core/answer-rich-view.constants';

import type { AnswerRichWording } from '../../core/answer-rich-view.types';
import type { RegisterFeature } from '../feature-host.types';

const requestSchema = z
  .object({
    id: z.number().int().nonnegative(),
    text: z.string().max(ANSWER_RICH_MAX_ANSWER_LENGTH),
  })
  .strict();

const wording: AnswerRichWording = {
  connection: (from, to) => vscode.l10n.t('{0} leads to {1}', from, to),
  flowchartName: (steps, links) =>
    vscode.l10n.t('Flowchart. Steps: {0}. Links: {1}.', steps, links),
  labelledConnection: (from, to, label) => vscode.l10n.t('{0} leads to {1}: {2}', from, to, label),
  sequenceName: (participants, messages) =>
    vscode.l10n.t('Sequence diagram. Participants: {0}. Messages: {1}.', participants, messages),
};

/**
 * Draws the diagrams and formulas of a finished answer. The panel sends the answer it is showing and
 * gets back shapes and MathML nodes, never markup; a request it cannot read is dropped, which leaves
 * the answer as plain text.
 */
export const registerAnswerRich: RegisterFeature = (host) => [
  host.chatView.extras.on(ANSWER_RICH_EXTRA_ID, async (payload, panel) => {
    const request = requestSchema.safeParse(payload);
    if (!request.success) return;
    const parts = answerRichParts(request.data.text, { now: () => performance.now(), wording });
    await panel.reply({ id: request.data.id, parts });
  }),
];
