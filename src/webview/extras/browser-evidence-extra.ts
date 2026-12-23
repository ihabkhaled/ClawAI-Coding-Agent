import type { ChatExtra } from '../chat-extras.types';
import type { ChatMarkupTranslator } from '../chat-markup.types';

/** Labels travel as data attributes: `browser-evidence.js` has no translator of its own. */
function renderBrowserEvidence(translated: ChatMarkupTranslator): string {
  return `
    <details id="browserEvidence" class="browser-evidence" hidden
      data-label-comment-step="${translated('Comment on this step')}"
      data-label-comment-screenshot="${translated('Comment on this screenshot')}"
      data-label-comment-field="${translated('Your comment')}"
      data-label-send="${translated('Send to the conversation')}"
      data-label-sent="${translated('Your comment was sent to the conversation.')}"
      data-label-show="${translated('Show screenshot')}"
      data-label-hide="${translated('Hide screenshot')}"
      data-label-gone="${translated('This screenshot is no longer available.')}"
      data-label-alt="${translated('Screenshot of the page at step {0}')}"
      data-label-errors="${translated('New console errors: {0}. New network errors: {1}.')}"
      data-label-failed="${translated('This step failed: {0}')}">
      <summary>
        <strong>${translated('Browser check')}</strong>
        <span id="browserEvidenceSummary"></span>
      </summary>
      <div class="browser-evidence-body">
        <ol id="browserEvidenceSteps" aria-label="${translated('Browser steps')}"></ol>
        <section id="browserEvidenceConsole" hidden>
          <h3>${translated('Console errors')}</h3>
          <ul></ul>
        </section>
        <section id="browserEvidenceNetwork" hidden>
          <h3>${translated('Network errors')}</h3>
          <ul></ul>
        </section>
        <section id="browserEvidenceComments" hidden>
          <h3>${translated('Your comments')}</h3>
          <ul></ul>
        </section>
      </div>
      <p id="browserEvidenceStatus" class="browser-evidence-status" role="status"></p>
    </details>`;
}

export const browserEvidenceExtra: ChatExtra = {
  id: 'browser-evidence',
  markup: renderBrowserEvidence,
};
