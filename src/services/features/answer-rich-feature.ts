import * as vscode from 'vscode';
import { z } from 'zod';

import { answerDirection } from '../../core/answer-direction';
import { safeAnswerLink } from '../../core/answer-link';
import { ANSWER_LINK_MAX_LENGTH } from '../../core/answer-link.constants';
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

const openSchema = z.object({ open: z.string().max(ANSWER_LINK_MAX_LENGTH) }).strict();

const wording: AnswerRichWording = {
  chartName: (values) => vscode.l10n.t('Chart. Values: {0}.', values),
  connection: (from, to) => vscode.l10n.t('{0} leads to {1}', from, to),
  flowchartName: (steps, links) =>
    vscode.l10n.t('Flowchart. Steps: {0}. Links: {1}.', steps, links),
  labelledConnection: (from, to, label) => vscode.l10n.t('{0} leads to {1}: {2}', from, to, label),
  sequenceName: (participants, messages) =>
    vscode.l10n.t('Sequence diagram. Participants: {0}. Messages: {1}.', participants, messages),
};

/** The panel only names an address: the host checks it again before anything opens. */
async function openLink(address: string): Promise<void> {
  const link = safeAnswerLink(address);
  if (link !== undefined) await vscode.env.openExternal(vscode.Uri.parse(link, true));
}

/**
 * Draws a finished answer and opens its links. The panel sends the answer it is showing and gets back
 * text, shapes and MathML nodes, never markup; a request it cannot read is dropped, which leaves the
 * answer as plain text.
 */
export const registerAnswerRich: RegisterFeature = (host) => [
  host.chatView.extras.on(ANSWER_RICH_EXTRA_ID, async (payload, panel) => {
    const opened = openSchema.safeParse(payload);
    if (opened.success) {
      await openLink(opened.data.open);
      return;
    }
    const request = requestSchema.safeParse(payload);
    if (!request.success) return;
    const parts = answerRichParts(request.data.text, { now: () => performance.now(), wording });
    const direction = answerDirection(parts);
    await panel.reply({
      id: request.data.id,
      parts,
      ...(direction === undefined ? {} : { direction }),
    });
  }),
];
