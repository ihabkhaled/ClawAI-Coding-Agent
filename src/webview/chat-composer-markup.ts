import { iconMarkup } from './chat-icons';
import { renderModeControl, renderModeMenu } from './chat-mode-markup';
import { renderStatusLine } from './chat-status-markup';

import type { ChatMarkupTranslator } from './chat-markup.types';

/**
 * One box: the text, then one row with add, dictate, run mode, model, effort, permission mode
 * and Send. The add menu is short (attach, mention, browse the web); everything else waits
 * under "More options". `menuTools` is where the goal mode and conversation tool scripts put their controls; the
 * context meter goes into the panel behind the ring on the status line.
 */
export function renderComposerMarkup(translated: ChatMarkupTranslator): string {
  return `<form id="composer" class="composer">
      <div class="composer-card">
        <div id="contextHint" class="context-hint">
          <span class="context-icon" aria-hidden="true">&#9101;</span>
          <span id="contextHintText">${translated('Smart context will choose the best available source')}</span>
        </div>
        <label class="sr-only" for="prompt">${translated('Ask ClawAI')}</label>
        <textarea id="prompt" class="prompt-field" rows="2" maxlength="20000" placeholder="${translated('Ask ClawAI to inspect, plan, or build…')}" required dir="auto"></textarea>
        <p id="contextWarning" class="context-warning" role="status" aria-live="polite" hidden></p>
        <div id="mentionPanel" class="mention-panel" hidden>
          <ul id="mentionList" class="mention-list" role="listbox" aria-label="${translated('Workspace files')}"></ul>
        </div>
        <p id="mentionStatus" class="sr-only" role="status" aria-live="polite"></p>
        <div id="attachmentTray" class="attachment-tray" hidden>
          <div id="attachmentList" class="attachment-list" role="list" aria-label="${translated('Attachments')}"></div>
          <p id="attachmentStatus" class="attachment-status" role="status" aria-live="polite"></p>
        </div>
        <div class="control-rail primary-control-rail">
          <input id="attachmentInput" class="sr-only" type="file" multiple>
          <details id="moreSettings" class="more-settings">
            <summary id="moreSettingsSummary" title="${translated('More settings')}">${iconMarkup('plus')}<span class="sr-only">${translated('More settings')}</span></summary>
            <div class="secondary-controls">
              <div class="menu-actions">
                <button id="attachmentButton" class="icon-button attachment-button" type="button" title="${translated('Attach files')}" aria-label="${translated('Attach files')}">
                  ${iconMarkup('attach')}
                </button>
                <button id="mentionButton" class="icon-button mention-button" type="button" title="${translated('Mention file')}" aria-label="${translated('Mention file')}">
                  <span class="claw-icon" aria-hidden="true">@</span>
                </button>
              </div>
              <label class="compact-control menu-row" for="researchMode">${iconMarkup('globe')}<span>${translated('Browse web')}</span>
                <select id="researchMode" aria-label="${translated('Web research')}" title="${translated('Automatic')}">
                  <option value="AUTO">${translated('Automatic')}</option>
                  <option value="NONE">${translated('Off')}</option>
                  <option value="SEARCH">${translated('Search')}</option>
                  <option value="SEARCH_FETCH">${translated('Search + fetch')}</option>
                  <option value="SEARCH_EXTRACT">${translated('Search + extract')}</option>
                </select>
              </label>
              <details id="moreOptions" class="more-options">
                <summary>${translated('More options')}</summary>
                <div class="more-grid">
                  <div class="menu-actions">
                    <button id="browserAttachButton" class="icon-button browser-attach-button" type="button" title="${translated('Attach the agent browser page')}" aria-label="${translated('Attach the agent browser page')}">
                      ${iconMarkup('globe')}
                    </button>
                    <button id="focusToggle" class="icon-button focus-toggle" type="button" aria-pressed="false" title="${translated('Focus view')}" aria-label="${translated('Focus view')}">
                      <span aria-hidden="true">&#9678;</span>
                    </button>
                  </div>
                  <div id="menuTools" class="menu-tools"></div>
                  <div class="menu-model">
                    <button id="routeToggle" class="route-summary" type="button" aria-expanded="false" aria-controls="routeRail">
                      <span class="route-copy">
                        <small class="route-eyebrow">${translated('Current model')}</small>
                        <strong id="routeModel">AUTO</strong>
                      </span>
                      <span class="chevron" aria-hidden="true">${iconMarkup('chevron')}</span>
                    </button>
                    <dl id="routeRail" class="route-rail" hidden>
                      <div><dt>${translated('Routing')}</dt><dd id="routeMode">${translated('Automatic')}</dd></div>
                      <div><dt>${translated('Context used')}</dt><dd id="contextCount">${translated('Not collected yet')}</dd></div>
                      <div><dt>${translated('Agent behavior')}</dt><dd id="agentBehavior">${translated('Coding automatically')}</dd></div>
                      <div><dt>${translated('Conversation token usage')}</dt><dd><span id="conversationTokenMeter" class="conversation-token-meter" role="status" aria-live="polite"><span id="tokenCount">&mdash;</span></span></dd></div>
                    </dl>
                  </div>
                  <label class="compact-control" for="speedMode"><span>${translated('Speed')}</span>
                    <select id="speedMode" aria-label="${translated('Speed')}" title="${translated('Standard')}">
                      <option value="1X">${translated('Standard')}</option>
                      <option value="2X">${translated('Fast')}</option>
                      <option value="THOROUGH">${translated('Thorough')}</option>
                    </select>
                  </label>
                  <label class="compact-control" for="contextMode"><span>${translated('Context')}</span>
                    <select id="contextMode" aria-label="${translated('Context')}" title="${translated('Smart context')}">
                      <option value="smart">${translated('Smart context')}</option>
                      <option value="file">${translated('Active file')}</option>
                      <option value="selection">${translated('Selection')}</option>
                      <option value="workspace">${translated('Workspace')}</option>
                      <option value="none">${translated('None')}</option>
                    </select>
                  </label>
                  <label class="compact-control" for="themeMode"><span>${translated('Theme')}</span>
                    <select id="themeMode" aria-label="${translated('Theme')}" title="${translated('Follow VS Code')}">
                      <option value="system">${translated('Follow VS Code')}</option>
                      <option value="light">${translated('Light')}</option>
                      <option value="dark">${translated('Dark')}</option>
                    </select>
                  </label>
                  <div class="secondary-actions">
                    <button id="externalOutputButton" class="quiet-button external-output-button" type="button">${translated('Output folders')}</button>
                    <p class="menu-note">${translated('Folders outside your project that you let the agent create or change files in. You approve each write.')}</p>
                    <button id="connectionSettingsButton" class="quiet-button external-output-button" type="button">${translated('App connections')}</button>
                  </div>
                </div>
              </details>
            </div>
          </details>
          <button id="voiceButton" class="icon-button voice-button" type="button" aria-pressed="false" title="${translated('Dictate')}" aria-label="${translated('Dictate')}">
            ${iconMarkup('mic')}
          </button>
          <label class="compact-control run-control" for="runMode"><span>${translated('Run')}</span>
            <select id="runMode" aria-label="${translated('Run')}" title="${translated('Agent')}">
              <option value="agent">${translated('Agent')}</option>
              <option value="chat">${translated('Chat')}</option>
              <option value="compare">${translated('Compare')}</option>
              <option value="judge">${translated('Compare + Judge')}</option>
            </select>
          </label>
          <label class="compact-control model-control" for="modelSelect"><span>${translated('Model')}</span>
            <select id="modelSelect" aria-label="${translated('Model')}" title="${translated('Automatic routing')}">
              <option value="AUTO">${translated('Automatic routing')}</option>
            </select>
          </label>
          <label class="compact-control effort-control" for="effortMode"><span>${translated('Run size')}</span>
            <select id="effortMode" aria-label="${translated('Run size')}" title="${translated('Ultra')}">
              <option value="LOW">${translated('Low')}</option>
              <option value="MEDIUM">${translated('Medium')}</option>
              <option value="HIGH">${translated('High')}</option>
              <option value="MAX">${translated('Max')}</option>
              <option value="XHIGH">${translated('xHigh')}</option>
              <option value="ULTRA">${translated('Ultra')}</option>
            </select>
          </label>
          <label class="compact-control effort-control" for="modelEffort"><span>${translated('Model effort')}</span>
            <select id="modelEffort" aria-label="${translated('Model effort')}" title="${translated('How hard the model thinks. Higher costs more.')}">
              <option value="MINIMAL">${translated('Instant')}</option>
              <option value="LOW">${translated('Low')}</option>
              <option value="MEDIUM">${translated('Medium')}</option>
              <option value="HIGH">${translated('High')}</option>
              <option value="XHIGH">${translated('Extra high')}</option>
              <option value="MAX">${translated('Max')}</option>
            </select>
          </label>
          <div class="actions">
            ${renderModeControl(translated)}
            <button id="sendButton" class="send-button" type="submit" aria-label="${translated('Send message')}" title="${translated('Send · Enter')}">
              <span id="sendButtonLabel" class="send-label">${translated('Send')}</span>
              ${iconMarkup('send')}
            </button>
          </div>
        </div>
      </div>
      ${renderModeMenu(translated)}
      ${renderStatusLine(translated)}
    </form>`;
}
