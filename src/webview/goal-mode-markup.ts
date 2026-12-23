import type { ChatMarkupTranslator } from './chat-markup.types';

export {
  goalModeOpenMessage,
  toGoalModeRefusedMessage,
  toGoalModeStatusMessage,
} from '../core/goal-mode-messages';

function checkRowTemplate(translated: ChatMarkupTranslator): string {
  return `<template id="goalCheckTemplate">
      <div class="goal-check" role="listitem">
        <select class="goal-check-kind" aria-label="${translated('Kind of check')}">
          <option value="command">${translated('Command must succeed')}</option>
          <option value="person">${translated('I confirm it myself')}</option>
        </select>
        <input class="goal-check-text" type="text" maxlength="500" required aria-label="${translated('Done check')}">
        <button class="quiet-button goal-check-remove" type="button">${translated('Remove')}</button>
      </div>
    </template>`;
}

function formMarkup(translated: ChatMarkupTranslator): string {
  return `<form id="goalForm" class="goal-card" hidden>
      <p class="goal-hint">${translated('State a goal and the checks that must pass before this run ends. The model cannot edit these checks.')}</p>
      <label for="goalStatement">${translated('Goal')}</label>
      <textarea id="goalStatement" maxlength="2000" rows="3" required></textarea>
      <p class="goal-hint">${translated('A command check runs in the workspace folder after every turn, with your usual approvals. It passes when the command exits with 0.')}</p>
      <div id="goalChecks" class="goal-checks" role="list" aria-label="${translated('Done checks')}"></div>
      <button id="goalAddCheck" class="quiet-button" type="button">${translated('Add a check')}</button>
      <fieldset class="goal-limits">
        <legend>${translated('Required limits')}</legend>
        <label>${translated('Turn limit')}<input id="goalMaxTurns" type="number" min="1" max="100" step="1" required></label>
        <label>${translated('Time limit (minutes)')}<input id="goalMaxMinutes" type="number" min="1" max="120" step="1" required></label>
        <label>${translated('Spend limit (USD)')}<input id="goalMaxSpend" type="number" min="0.01" max="100" step="0.01" required></label>
      </fieldset>
      <p class="goal-hint">${translated('Spend counts everything this account uses while the goal runs, and is read every 30 seconds, so the last step can go slightly over.')}</p>
      <p id="goalRefusal" class="goal-refusal" role="alert"></p>
      <button id="goalStart" class="send-button goal-start" type="submit">${translated('Start goal mode')}</button>
    </form>`;
}

function liveMarkup(translated: ChatMarkupTranslator): string {
  return `<section id="goalLive" class="goal-card" hidden aria-label="${translated('Goal progress')}">
      <p id="goalLiveStatement" class="goal-live-statement" dir="auto"></p>
      <ul id="goalLiveChecks" class="goal-live-checks" aria-label="${translated('Done checks')}"></ul>
      <p id="goalLiveUsage" class="goal-hint"></p>
      <p id="goalLiveState" role="status" aria-live="polite"></p>
      <form id="goalAnswer" class="goal-answer" hidden>
        <label for="goalAnswerNote">${translated('What is missing? (optional)')}</label>
        <input id="goalAnswerNote" type="text" maxlength="500">
        <div class="goal-actions">
          <button id="goalAnswerYes" class="quiet-button" type="button">${translated('Yes, all done')}</button>
          <button class="quiet-button" type="submit">${translated('Not yet, keep going')}</button>
        </div>
      </form>
      <div class="goal-actions">
        <button id="goalStop" class="quiet-button" type="button">${translated('Stop')}</button>
        <button id="goalClose" class="quiet-button" type="button" hidden>${translated('Close')}</button>
      </div>
    </section>`;
}

/**
 * Goal mode above the composer: a button, the form with the goal, its done
 * checks and the three required limits, and the live view while a goal runs.
 * It stays hidden until its own script shows it.
 */
export function renderGoalModeMarkup(translated: ChatMarkupTranslator): string {
  return `<div id="goalMode" class="goal-mode" hidden data-label-met="${translated('Passed')}" data-label-open="${translated('Not passed yet')}">
    <button id="goalToggle" class="quiet-button" type="button" aria-expanded="false" aria-controls="goalForm">${translated('Goal mode')}</button>
    ${formMarkup(translated)}
    ${liveMarkup(translated)}
    ${checkRowTemplate(translated)}
  </div>`;
}
