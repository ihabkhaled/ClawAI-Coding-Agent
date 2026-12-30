import type { ChatExtra } from '../chat-extras.types';

/**
 * The chat history and model lists. Both stay `<select>` elements that hold the
 * data and the choice; the script only draws what opens in their place.
 */
export const pickersExtra: ChatExtra = {
  id: 'pickers',
  markup: (translated) =>
    `<div id="pickersLabels" hidden data-history="${translated('Conversation history')}" data-model="${translated('Model')}" data-pinned="${translated('Pinned')}" data-search="${translated('Search models')}" data-no-match="${translated('No matching models')}" data-effort="${translated('Effort')}" data-compare="${translated('Compare models')}" data-judge="${translated('Judge model')}"></div>`,
};
