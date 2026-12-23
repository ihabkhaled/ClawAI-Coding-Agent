import { NEXT_PROMPT_EXTRA_ID } from '../../core/next-prompt.constants';

import type { ChatExtra } from '../chat-extras.types';

/** One suggested next message above an empty message box; hidden until the host sends one. */
export const nextPromptExtra: ChatExtra = {
  id: NEXT_PROMPT_EXTRA_ID,
  markup: (
    translated,
  ) => `<section id="nextPrompt" class="next-prompt" aria-label="${translated('Suggested next message')}" hidden>
      <div class="next-prompt-suggestion">
        <span class="next-prompt-label">${translated('Suggested next message')}</span>
        <span id="nextPromptText" class="next-prompt-text" role="status" dir="auto"></span>
        <span class="next-prompt-hint">${translated('Press Tab to put it in the message box')}</span>
      </div>
      <button id="nextPromptUse" class="quiet-button" type="button">${translated('Use suggestion')}</button>
      <button id="nextPromptDismiss" class="quiet-button" type="button">${translated('Dismiss')}</button>
    </section>`,
};
