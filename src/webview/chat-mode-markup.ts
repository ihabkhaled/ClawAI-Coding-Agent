import { iconMarkup } from './chat-icons';

import type { ChatMarkupTranslator } from './chat-markup.types';
import type { ChatModeChoice } from './chat-mode-markup.types';

/**
 * The one permission mode selector, in the order the menu shows it. `AUTONOMOUS_SCOPED` is shown
 * as "Auto": only the name changed, so its limits are exactly what they were. Every sentence is
 * a literal `translated(...)` call, which is how the locale build finds it.
 */
export function chatModeChoices(translated: ChatMarkupTranslator): readonly ChatModeChoice[] {
  return [
    {
      value: 'ASK',
      label: translated('Manual'),
      description: translated('Ask before edits and commands'),
    },
    {
      value: 'ENTERPRISE_LOCKED',
      label: translated('Strict'),
      description: translated('Ask every time and remember nothing'),
    },
    {
      value: 'AUTO_EDIT',
      label: translated('Accept edits'),
      description: translated('Apply file edits, still ask for commands'),
    },
    {
      value: 'PLAN',
      label: translated('Plan'),
      description: translated('Read only, propose a plan'),
    },
    {
      value: 'AUTONOMOUS_SCOPED',
      label: translated('Auto'),
      description: translated('Decide inside the limits you set'),
    },
    {
      value: 'BYPASS_PERMISSIONS',
      label: translated('Bypass permissions'),
      description: translated('Asks only before risky or paid actions. Dangerous.'),
    },
  ];
}

/**
 * The button at the bottom right. The select behind it holds the value `chat.js` reads and
 * writes; `media/extras/composer-bar.js` mirrors it onto the button and the menu.
 */
export function renderModeControl(translated: ChatMarkupTranslator): string {
  const options = chatModeChoices(translated)
    .map(({ value, label }) => `<option value="${value}">${label}</option>`)
    .join('');
  return `<button id="modeButton" class="mode-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="modeMenu" title="${translated('Permission mode')}"><span id="modeButtonLabel">${translated('Manual')}</span><span class="chevron" aria-hidden="true">${iconMarkup('chevron')}</span></button>
            <select id="permissionMode" class="sr-only" tabindex="-1" aria-hidden="true">${options}</select>`;
}

export function renderModeMenu(translated: ChatMarkupTranslator): string {
  const items = chatModeChoices(translated)
    .map(
      ({ value, label, description }) =>
        `<button class="mode-option" type="button" role="menuitemradio" aria-checked="false" tabindex="-1" data-mode="${value}"><span class="mode-swatch" aria-hidden="true"></span><span class="mode-copy"><span class="mode-name">${label}</span><small>${description}</small></span></button>`,
    )
    .join('');
  return `<div id="modeMenu" class="composer-pop" hidden>
        <p class="composer-pop-heading">${translated('Permission mode')}</p>
        <div role="menu" aria-label="${translated('Permission mode')}">${items}</div>
        <p class="composer-pop-foot">${translated('Shift+Tab to switch')}</p>
      </div>`;
}
