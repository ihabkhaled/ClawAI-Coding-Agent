import type { ChatMarkupTranslator } from './chat-markup.types';

/**
 * The row of conversation tools above the composer: find, pin, quote and bookmarks.
 *
 * `media/extras/chat-navigation.js` runs it. Every sentence the script shows is carried here,
 * already translated and escaped, in a data attribute, so the script holds no text of its own;
 * `{0}` and `{1}` are replaced there with plain values.
 */
export function renderChatNavigationMarkup(translated: ChatMarkupTranslator): string {
  return `<section id="chatNav" class="chat-nav" aria-label="${translated('Navigate this conversation')}"
      data-count="${translated('{0} of {1}')}"
      data-count-capped="${translated('{0} of more than {1}')}"
      data-no-matches="${translated('No matches')}"
      data-quoted="${translated('Quote added to the message box')}"
      data-bookmark="${translated('Bookmark')}"
      data-not-saved="${translated('This answer is not saved yet. Try again in a moment.')}"
      data-copy="${translated('Copy')}"
      data-copied="${translated('Copied')}"
      data-code-summary="${translated('Code in this answer ({0})')}"
      data-code-block="${translated('Code block {0}')}"
      data-insert="${translated('Insert at cursor')}"
      data-apply="${translated('Apply to a file')}"
      data-save="${translated('Save as new file')}"
      data-open="${translated('Open in a new editor')}"
      data-pinned="${translated('Pinned')}"
      data-remove="${translated('Remove bookmark')}" hidden>
      <div class="chat-nav-bar" role="toolbar" aria-label="${translated('Navigate this conversation')}">
        <button id="chatNavFind" class="quiet-button" type="button" aria-expanded="false" aria-controls="chatNavFindBar">${translated('Find')}</button>
        <button id="chatNavPin" class="quiet-button" type="button" aria-pressed="false" disabled>${translated('Pin conversation')}</button>
        <button id="chatNavQuote" class="quiet-button" type="button" disabled>${translated('Quote selection')}</button>
        <button id="chatNavBookmarks" class="quiet-button" type="button" aria-expanded="false" aria-controls="chatNavBookmarkList">${translated('Bookmarks')}</button>
      </div>
      <div id="chatNavFindBar" class="chat-nav-find" role="search" hidden>
        <input id="chatNavFindInput" class="chat-nav-input" type="search" dir="auto" autocomplete="off" aria-label="${translated('Find in conversation')}">
        <span id="chatNavFindCount" class="chat-nav-count" role="status" aria-live="polite"></span>
        <button id="chatNavPrevious" class="quiet-button" type="button">${translated('Previous match')}</button>
        <button id="chatNavNext" class="quiet-button" type="button">${translated('Next match')}</button>
        <button id="chatNavFindClose" class="quiet-button" type="button">${translated('Close')}</button>
      </div>
      <div id="chatNavBookmarkList" class="chat-nav-bookmarks" tabindex="-1" hidden>
        <p id="chatNavNoBookmarks" class="chat-nav-empty">${translated('No bookmarked answers yet')}</p>
        <ul id="chatNavBookmarkItems" class="chat-nav-items"></ul>
        <button id="chatNavBookmarksClose" class="quiet-button" type="button">${translated('Close')}</button>
      </div>
      <p id="chatNavAnnouncer" class="sr-only" role="status"></p>
    </section>`;
}
