import type { ChatExtra } from '../chat-extras.types';

/** What the helper models said about the last run, and what the primary decided. */
export const modelTeamExtra: ChatExtra = {
  id: 'model-team',
  markup: (translated) => `
    <section id="modelTeam" class="model-team" aria-labelledby="modelTeamTitle" hidden>
      <div class="model-team-heading">
        <h2 id="modelTeamTitle">${translated('Model team')}</h2>
        <button id="modelTeamStop" class="quiet-button" type="button" hidden>${translated('Stop')}</button>
      </div>
      <p id="modelTeamStatus" class="model-team-status" role="status"></p>
      <details id="modelTeamDetails" class="model-team-details" open hidden>
        <summary>${translated('Findings and usage')}</summary>
        <ul id="modelTeamFindings" class="model-team-findings"></ul>
        <ul id="modelTeamNotes" class="model-team-notes"></ul>
      </details>
      <div id="modelTeamActions" class="model-team-actions" hidden>
        <button id="modelTeamFix" class="quiet-button" type="button">${translated('Put accepted fixes in the message box')}</button>
        <button id="modelTeamLog" class="quiet-button" type="button">${translated('Open decision log')}</button>
        <button id="modelTeamDismiss" class="quiet-button" type="button">${translated('Dismiss')}</button>
      </div>
    </section>`,
};
