import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { designCardsTranslations } from '../../scripts/design-cards-translations.mjs';
import { modelTeamExtra } from '../../src/webview/extras/model-team-extra';

const read = (...parts: string[]): string =>
  readFileSync(join(__dirname, '..', '..', ...parts), 'utf8');

const LOCALES = ['ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'ja', 'pt', 'ru', 'th', 'zh'];

describe('the redesigned Compare, Model team and Browser check cards', () => {
  it('translates every new message into every language', () => {
    const translations = designCardsTranslations;
    expect(Object.keys(translations)).toEqual(LOCALES);
    const messages = Object.keys(translations.ar ?? {});
    for (const locale of LOCALES) {
      for (const message of messages) {
        const text = translations[locale]?.[message] ?? '';
        expect(text, `${locale}: ${message}`).not.toBe('');
        expect(text.includes('{0}'), `${locale}: ${message}`).toBe(message.includes('{0}'));
      }
    }
  });

  it('shows the findings open and keeps Dismiss with the other actions', () => {
    const markup = modelTeamExtra.markup?.((message) => message) ?? '';
    expect(markup).toMatch(/<details id="modelTeamDetails"[^>]*\sopen\s/u);
    expect(markup.indexOf('id="modelTeamDismiss"')).toBeGreaterThan(
      markup.indexOf('id="modelTeamActions"'),
    );
  });

  it('opens a new browser report without reopening one the person folded', () => {
    const script = read('media', 'extras', 'browser-evidence.js');
    const replaced = script.indexOf('report?.reportId !== next?.reportId');
    const opened = script.indexOf('root.open = true');
    expect(opened).toBeGreaterThan(replaced);
    expect(opened).toBeLessThan(script.indexOf('report = next;'));
  });
});
