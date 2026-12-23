import type { ChatExtra } from '../chat-extras.types';

/** "Attach from the editor": the script moves the button into the message box's own row of buttons. */
export const editorReadersExtra: ChatExtra = {
  id: 'editor-readers',
  markup: (translated) => `
    <div id="editorReaders" hidden>
      <button id="editorReadersAttach" class="icon-button" type="button" title="${translated('Attach from the editor')}" aria-label="${translated('Attach from the editor')}">
        <svg class="claw-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 2.5h12v11H2zM4.5 6l2 2-2 2M8.5 10.5h3"/></svg>
      </button>
    </div>`,
};
