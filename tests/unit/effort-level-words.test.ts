import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

let bundle: Record<string, string> = {};

vi.mock('vscode', () => ({
  l10n: {
    t: (key: string, ...args: unknown[]) =>
      (bundle[key] ?? key).replace(/\{(\d+)\}/gu, (_match, index: string) =>
        String(args[Number(index)]),
      ),
  },
}));

function read(path: string): Record<string, string> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
}

// Low, Medium, High, Max, Ultra, xHigh: the web app's words, plus one for the run size xHigh.
const WORDS: Readonly<Record<string, readonly string[]>> = {
  ar: ['منخفض', 'متوسط', 'عالٍ', 'الأقصى', 'فائق', 'عالٍ جدًا'],
  de: ['Niedrig', 'Mittel', 'Hoch', 'Maximal', 'Ultra', 'Sehr hoch'],
  es: ['Bajo', 'Medio', 'Alto', 'Máximo', 'Ultra', 'Muy alto'],
  fa: ['کم', 'متوسط', 'زیاد', 'حداکثر', 'اولترا', 'خیلی زیاد'],
  fr: ['Faible', 'Moyen', 'Élevé', 'Max', 'Ultra', 'Très élevé'],
  hi: ['कम', 'मध्यम', 'उच्च', 'अधिकतम', 'अल्ट्रा', 'बहुत उच्च'],
  it: ['Basso', 'Medio', 'Alto', 'Massimo', 'Ultra', 'Molto alto'],
  ja: ['低', '中', '高', '最大', 'ウルトラ', '特高'],
  pt: ['Baixo', 'Médio', 'Alto', 'Máximo', 'Ultra', 'Muito alto'],
  ru: ['Низкое', 'Среднее', 'Высокое', 'Максимум', 'Ультра', 'Очень высокое'],
  th: ['ต่ำ', 'ปานกลาง', 'สูง', 'สูงสุด', 'อัลตรา', 'สูงมาก'],
  zh: ['低', '中', '高', '最大', '超高', '很高'],
};
const KEYS = ['Low', 'Medium', 'High', 'Max', 'Ultra', 'xHigh'] as const;

describe.each(Object.entries(WORDS))('effort levels [%s]', (locale, words) => {
  it('has its own word for every level', () => {
    const translated = read(`l10n/bundle.l10n.${locale}.json`);
    expect(KEYS.map((key) => translated[key])).toEqual(words);
  });

  it('names the levels in that language in the notice under an answer', async () => {
    bundle = read(`l10n/bundle.l10n.${locale}.json`);
    const { withEffortNotice } = await import('../../src/webview/effort-notice');
    const message = {
      content: 'x',
      metadata: { effortNotice: { requested: 'HIGH', applied: 'LOW' } },
    };
    const { content } = withEffortNotice(message as never);
    expect(content).toContain(words[2]);
    expect(content).toContain(words[0]);
  });
});

describe('the Persian bundles', () => {
  it.each(['l10n/bundle.l10n.fa.json', 'package.nls.fa.json'])(
    '%s writes numbers with Latin digits',
    (path) => {
      const native = Object.values(read(path)).filter((value) =>
        /[\u0660-\u0669\u06F0-\u06F9]/u.test(value),
      );
      expect(native).toEqual([]);
    },
  );
});
