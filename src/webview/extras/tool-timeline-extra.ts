import type { ChatExtra } from '../chat-extras.types';
import type { ChatMarkupTranslator } from '../chat-markup.types';

/** The words of a group's header; the script fills the numbers in. */
function labels(translated: ChatMarkupTranslator): string {
  return `<div id="toolTimelineLabels" hidden
      data-explored="${translated('Explored')}"
      data-worked="${translated('Worked')}"
      data-read-one="${translated('{0} file')}" data-read-many="${translated('{0} files')}"
      data-search-one="${translated('{0} search')}" data-search-many="${translated('{0} searches')}"
      data-list-one="${translated('{0} listing')}" data-list-many="${translated('{0} listings')}"
      data-edit-one="${translated('{0} edit')}" data-edit-many="${translated('{0} edits')}"
      data-run-one="${translated('{0} command')}" data-run-many="${translated('{0} commands')}"
      data-web-one="${translated('{0} web call')}" data-web-many="${translated('{0} web calls')}"
      data-other-one="${translated('{0} other step')}" data-other-many="${translated('{0} other steps')}"
      data-failed="${translated('{0} failed')}"
      data-recovered="${translated('{0} failed, then passed')}"
      data-earlier="${translated('+{0} earlier')}"></div>`;
}

/** The tool timeline answers no messages: the panel script draws the rows itself. */
export const toolTimelineExtra: ChatExtra = { id: 'tool-timeline', markup: labels };
