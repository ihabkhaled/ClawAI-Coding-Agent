import { ANSWER_RICH_EXTRA_ID } from '../../core/answer-rich-view.constants';

import type { ChatExtra } from '../chat-extras.types';

/** Diagrams and formulas in finished answers. The markup only carries translated labels. */
export const answerRichExtra: ChatExtra = {
  id: ANSWER_RICH_EXTRA_ID,
  markup: (translated) =>
    [
      '<div id="answerRich" hidden',
      ` data-formula="${translated('Formula')}"`,
      ` data-show-source="${translated('Show source')}"`,
      ` data-show-answer-source="${translated('Show the answer as it was written')}"`,
      ` data-in-words="${translated('Diagram in words')}"`,
      '></div>',
    ].join(''),
};
