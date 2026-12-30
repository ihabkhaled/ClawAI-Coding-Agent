import type { ChatMarkupTranslator } from './chat-markup.types';

/**
 * The quiet line under the composer box: the running count, the Shift+Tab hint and the context
 * ring. The panel
 * behind the ring is where `media/extras/context-meter.js` puts its meter and breakdown.
 */
export function renderStatusLine(translated: ChatMarkupTranslator): string {
  return `<div class="composer-status">
        <button id="agentsToggle" class="agents-toggle" type="button" aria-expanded="false" aria-controls="agentsPanel" data-none="${translated('No agents running')}" data-one="${translated('1 agent running')}" data-many="${translated('{0} agents running')}" data-running="${translated('Running')}" data-waiting="${translated('Waiting')}" data-stop="${translated('Stop')}" data-done="${translated('Done')}" data-open="${translated('Open Agents and Runs')}">${translated('No agents running')}</button>
        <span class="composer-status-end">
          <span class="mode-hint">${translated('Shift+Tab to change mode')}</span>
          <button id="contextRing" class="context-ring" type="button" aria-expanded="false" aria-controls="contextPanel" title="${translated('Context usage')}" hidden><span class="context-ring-dial" aria-hidden="true"></span><span class="sr-only">${translated('Context usage')}</span><span id="contextRingValue"></span></button>
        </span>
      </div>
      <div id="contextPanel" class="composer-pop" hidden><div id="composerContext" class="menu-context"></div></div>
      <div id="agentsPanel" class="composer-pop" hidden></div>`;
}
