import type { ChatExtra } from '../chat-extras.types';
import type { ChatMarkupTranslator } from '../chat-markup.types';

/** The pages the header menu opens, in the order they are listed. */
export function renderPageNav(translated: ChatMarkupTranslator): string {
  const pages: readonly (readonly [string, string])[] = [
    ['history', translated('History')],
    ['rewind', translated('Rewind')],
    ['needs-you', translated('Needs you')],
    ['agents', translated('Agents and runs')],
    ['findings', translated('Review findings')],
    ['files', translated('Delivered files')],
    ['specs', translated('Specs')],
    ['plugins', translated('Plugins and MCP')],
    ['usage', translated('Usage')],
    ['permissions', translated('Permissions')],
    ['server', translated('Server')],
    ['pair', translated('Pair with phone')],
    ['settings', translated('Settings')],
  ];
  const items = pages
    .map(
      ([id, label]) =>
        `<button type="button" class="quiet-button page-link" data-page="${id}">${label}</button>`,
    )
    .join('');
  return `<nav id="pageNav" class="page-nav" aria-label="${translated('Pages')}">${items}</nav>`;
}

/** An empty page; `panel-pages.js` fills it with what the host sends, as text only. */
function renderPanelPage(translated: ChatMarkupTranslator): string {
  return `
    <section id="panelPage" class="panel-page" role="dialog" aria-labelledby="panelPageTitle" hidden>
      <header class="panel-page-header">
        <button id="panelPageBack" class="icon-button" type="button" aria-label="${translated('Back')}">&#8249;</button>
        <strong id="panelPageTitle"></strong>
        <small id="panelPageSub"></small>
      </header>
      <input id="panelPageSearch" class="panel-page-search" type="search" hidden>
      <div id="panelPageBody" class="panel-page-body"></div>
      <footer id="panelPageFooter" class="panel-page-footer"></footer>
    </section>`;
}

export const panelPagesExtra: ChatExtra = { id: 'panel-pages', markup: renderPanelPage };
