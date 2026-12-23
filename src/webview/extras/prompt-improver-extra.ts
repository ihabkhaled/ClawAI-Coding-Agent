import type { ChatExtra } from '../chat-extras.types';

/** "Improve my prompt": the script moves the button into the message box's own row of buttons. */
export const promptImproverExtra: ChatExtra = {
  id: 'prompt-improver',
  markup: (translated) => `
    <div id="promptImprover" class="prompt-improver" hidden
      data-working="${translated('Rewriting your message…')}"
      data-done="${translated('Rewritten. Check it before you send it.')}"
      data-restored="${translated('Your original message is back.')}"
      data-edited="${translated('You changed your message meanwhile, so it was left as you wrote it.')}"
      data-stopped="${translated('Stopped. Your message is unchanged.')}"
      data-too-long="${translated('Your message is too long to rewrite.')}"
      data-undo="${translated('Undo the rewrite')}"
      data-use="${translated('Use the rewrite')}">
      <button id="promptImproverStart" class="icon-button" type="button" disabled aria-label="${translated('Improve my prompt')}" title="${translated('Improve my prompt: rewrites your draft more clearly. It uses your ClawAI allowance and never sends the message for you.')}">
        <svg class="claw-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m2 14 7.5-7.5M11 1.5v3M9.5 3h3M13.5 7v2M12.5 8h2M5.5 2.5v2M4.5 3.5h2"/></svg>
      </button>
      <span id="promptImproverStatus" class="prompt-improver-status" role="status"></span>
      <button id="promptImproverCancel" class="quiet-button" type="button" hidden>${translated('Cancel')}</button>
      <button id="promptImproverSwap" class="quiet-button" type="button" hidden></button>
    </div>`,
};
