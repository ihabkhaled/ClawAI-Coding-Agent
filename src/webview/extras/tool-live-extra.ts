import type { ChatExtra } from '../chat-extras.types';
import type { ChatMarkupTranslator } from '../chat-markup.types';

/** The one line that says a run is still working, and for how long. */
function labels(translated: ChatMarkupTranslator): string {
  return `<div id="toolLiveLabels" hidden
      data-working="${translated('Working… {0}s')}"
      data-stop="${translated('Esc to stop')}"
      data-quiet="${translated('No update for {0} s')}"></div>`;
}

export const toolLiveExtra: ChatExtra = { id: 'tool-live', markup: labels };
