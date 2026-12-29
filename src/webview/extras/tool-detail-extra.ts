import type { ChatExtra } from '../chat-extras.types';
import type { ChatMarkupTranslator } from '../chat-markup.types';

/** What a row unfolds into: a command's output or an edit's diff. Drawn by the panel script. */
function labels(translated: ChatMarkupTranslator): string {
  return `<div id="toolDetailLabels" hidden
      data-output="${translated('Show output')}"
      data-changes="${translated('Show changes')}"
      data-all="${translated('Show all {0} lines')}"
      data-diff="${translated('Open diff')}"
      data-revert="${translated('Revert')}"
      data-earlier="${translated('Earlier lines are not shown')}"
      data-more="${translated('Some lines are not shown')}"></div>`;
}

export const toolDetailExtra: ChatExtra = { id: 'tool-detail', markup: labels };
