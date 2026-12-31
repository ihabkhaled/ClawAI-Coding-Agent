import { describe, expect, it, vi } from 'vitest';

import { withAnswerText } from '../../src/services/answer-text';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

describe('a blank answer', () => {
  it('says the model returned nothing', () => {
    expect(withAnswerText({ content: ' \n ' })).toEqual({
      content: 'The model returned an empty answer.',
    });
  });

  it('leaves words, edit plans and compare results alone', () => {
    for (const result of [{ content: 'ok' }, { content: '', editPlan: {} }, { compare: {} }]) {
      expect(withAnswerText(result)).toBe(result);
    }
  });
});
