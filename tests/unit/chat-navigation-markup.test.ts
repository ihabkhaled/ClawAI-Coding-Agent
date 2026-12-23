import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { renderChatNavigationMarkup } from '../../src/webview/chat-navigation-markup';
import { chatNavigationExtra } from '../../src/webview/extras/chat-navigation-extra';

/** Marks every string that passed through the translator. */
const marked = (message: string): string => `[[${message}]]`;

describe('renderChatNavigationMarkup', () => {
  const html = renderChatNavigationMarkup(marked);

  it('is hidden until the script has run', () => {
    expect(html).toMatch(/<section id="chatNav"[^>]* hidden>/u);
  });

  it('carries every sentence the script shows through the translator', () => {
    const values = [...html.matchAll(/ data-[a-z-]+="([^"]*)"/gu)].map((match) => match[1]);
    expect(values).toHaveLength(16);
    for (const value of values) expect(value).toMatch(/^\[\[.+\]\]$/u);
    expect(html).toContain('data-count="[[{0} of {1}]]"');
  });

  it('names every control and the search box for a screen reader', () => {
    expect(html).toContain('aria-label="[[Find in conversation]]"');
    expect(html).toMatch(/role="toolbar" aria-label="\[\[Navigate this conversation\]\]"/u);
    expect(html).toMatch(/id="chatNavPin"[^>]* aria-pressed="false"/u);
    expect(html).toMatch(
      /id="chatNavFind"[^>]* aria-expanded="false" aria-controls="chatNavFindBar"/u,
    );
    expect(html).toMatch(/id="chatNavFindCount"[^>]* role="status" aria-live="polite"/u);
  });

  it('lets the search text follow its own direction and sets no inline style', () => {
    expect(html).toMatch(/id="chatNavFindInput"[^>]* dir="auto"/u);
    expect(html).not.toContain('style=');
  });

  it('is the markup of the chat-navigation extra', () => {
    expect(chatNavigationExtra.id).toBe('chat-navigation');
    expect(chatNavigationExtra.markup?.(marked)).toBe(html);
  });
});

describe('media/extras/chat-navigation.js', () => {
  const script = readFileSync('media/extras/chat-navigation.js', 'utf8');

  it('never builds markup from conversation text', () => {
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/u);
  });
});
