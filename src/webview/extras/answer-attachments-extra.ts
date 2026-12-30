import { ANSWER_ATTACHMENTS_EXTRA_ID } from '../../core/answer-attachments.constants';

import type { ChatExtra } from '../chat-extras.types';

/** Sources and file cards under a saved answer. The markup only carries translated labels. */
export const answerAttachmentsExtra: ChatExtra = {
  id: ANSWER_ATTACHMENTS_EXTRA_ID,
  markup: (translated) =>
    [
      '<div id="answerAttachments" hidden',
      ` data-sources="${translated('Sources ({0})')}"`,
      ` data-file="${translated('A file was made for this answer.')}"`,
      ` data-image="${translated('An image was made for this answer.')}"`,
      ` data-audio="${translated('A recording was made for this answer.')}"`,
      ` data-video="${translated('A video was made for this answer.')}"`,
      ` data-open="${translated('Open')}"`,
      ` data-save="${translated('Save as…')}"`,
      '></div>',
    ].join(''),
};
