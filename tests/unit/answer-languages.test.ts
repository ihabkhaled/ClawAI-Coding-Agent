/** One rich answer in every language the panel ships: tables, lists, code, maths, links and charts. */
import { describe, expect, it } from 'vitest';

import { chartLines, drawChart, readChart } from '../../src/core/answer-chart';
import { answerDirection } from '../../src/core/answer-direction';
import { answerRichParts } from '../../src/core/answer-rich-view';
import { resolveTextDirection } from '../../src/core/text-direction';

// [locale, a sentence, a second one]
const LANGUAGES = [
  ['en', 'Speed by engine', 'The faster one wins'],
  ['ar', 'سرعة كل محرك', 'الأسرع يفوز'],
  ['de', 'Tempo je Motor', 'Der schnellere gewinnt'],
  ['es', 'Velocidad por motor', 'Gana el más rápido'],
  ['fa', 'سرعت هر موتور', 'سریع‌تر برنده است'],
  ['fr', 'Vitesse par moteur', 'Le plus rapide gagne'],
  ['hi', 'हर इंजन की गति', 'तेज़ वाला जीतता है'],
  ['it', 'Velocità per motore', 'Vince il più veloce'],
  ['ja', 'エンジン別の速度', '速い方が勝ち'],
  ['pt', 'Velocidade por motor', 'O mais rápido vence'],
  ['ru', 'Скорость по движкам', 'Побеждает быстрый'],
  ['th', 'ความเร็วของแต่ละเครื่อง', 'ตัวที่เร็วกว่าชนะ'],
  ['zh', '各引擎的速度', '快的获胜'],
] as const;

const options = {
  now: () => 0,
  wording: {
    connection: (from: string, to: string) => `${from} > ${to}`,
    chartName: () => 'a chart',
    flowchartName: () => 'a flowchart',
    labelledConnection: (from: string, to: string, label: string) => `${from} > ${to}: ${label}`,
    sequenceName: () => 'a sequence',
  },
};

describe.each(LANGUAGES)('rich answer [%s]', (locale, title, line) => {
  const side = locale === 'ar' || locale === 'fa' ? 'rtl' : 'ltr';
  // Scripts written without spaces end a sentence, and a bare address, with their own marks.
  const stop = locale === 'zh' || locale === 'ja' ? '。' : locale === 'ar' ? '،' : '';

  it('reads every block the way its words run, and keeps code and maths left to right', () => {
    const answer = [
      `## ${title}`,
      `${line} https://example.com/a${stop}`,
      `- ${title} \`npm run x\`\n  - ${line}`,
      `| ${title} | ${line} |\n|:--|--:|\n| ${title} | 25.5 |`,
      `\`\`\`ts\nconst a = 1;\n\`\`\``,
      `${line} \\(x^2 + 1\\) 5$`,
      `**${title}**`,
    ].join('\n\n');
    const parts = answerRichParts(answer, options);
    expect(answerDirection(parts)).toBe(side);
    const byKind = (kind: string) => parts.filter((part) => part.kind === kind);
    expect(byKind('heading')[0]).toMatchObject({ direction: side });
    expect(byKind('list')[0]).toMatchObject({ direction: side });
    expect(byKind('table')[0]).toMatchObject({ align: ['start', 'end'], direction: side });
    expect(byKind('source')[0]).toEqual({ kind: 'source', source: 'const a = 1;' });
    const drawn = JSON.stringify(parts);
    expect(drawn).toContain('"kind":"math"');
    expect(drawn).toContain('"kind":"strong"');
    expect(drawn).toContain('"href":"https://example.com/a"');
    expect(drawn).not.toContain('**');
  });

  it('writes chart values that a right-to-left line cannot reorder', () => {
    const chart = readChart(
      JSON.stringify({
        chartType: 'donut',
        title,
        unit: 'ms',
        series: [{ label: line, value: 25.5 }],
      }),
    );
    expect(chart).not.toBeNull();
    if (chart === null) return;
    const value = side === 'rtl' ? '\u206825.5 ms\u2069' : '25.5 ms';
    expect(chartLines(chart)).toContain(`${line}: ${value}`);
    const texts = drawChart(chart).shapes.flatMap((shape) =>
      shape.kind === 'text' ? [shape.text] : [],
    );
    expect(texts).toEqual([`${line}: ${value}`]);
    expect(resolveTextDirection(texts[0] ?? '')).toBe(side);
  });
});
