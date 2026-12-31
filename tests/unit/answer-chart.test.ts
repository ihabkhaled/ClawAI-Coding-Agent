import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { chartLines, chartValue, drawChart, readChart } from '../../src/core/answer-chart';
import { CHART_MAX_POINTS, CHART_WIDTH } from '../../src/core/answer-chart.constants';
import { answerRichParts } from '../../src/core/answer-rich-view';

import type { AnswerChart } from '../../src/core/answer-chart.types';

const chart = (patch: Partial<AnswerChart> = {}): AnswerChart => ({
  chartType: 'hbar',
  series: [
    { label: 'Fast', value: 10 },
    { label: 'Slow', value: 5 },
  ],
  ...patch,
});

const wording = {
  chartName: (values: number) => `chart ${String(values)}`,
  connection: () => '',
  flowchartName: () => '',
  labelledConnection: () => '',
  sequenceName: () => '',
};

const fence = (body: string) =>
  answerRichParts(`Before\n\`\`\`chart\n${body}\n\`\`\`\nafter`, { now: () => 0, wording });

describe('readChart', () => {
  it.each(['bar', 'hbar', 'line', 'donut'] as const)('reads a %s chart', (chartType) => {
    expect(readChart(JSON.stringify(chart({ chartType })))?.chartType).toBe(chartType);
  });

  it.each([
    'not json',
    '[]',
    JSON.stringify(chart({ series: [] })),
    JSON.stringify(chart({ series: [{ label: 'a', value: -1 }] })),
    JSON.stringify(chart({ series: [{ label: '', value: 1 }] })),
    JSON.stringify(chart({ series: [{ label: 'x'.repeat(61), value: 1 }] })),
    JSON.stringify(
      chart({
        series: Array.from({ length: CHART_MAX_POINTS + 1 }, () => ({ label: 'a', value: 1 })),
      }),
    ),
    JSON.stringify(chart({ chartType: 'donut', series: [{ label: 'a', value: 0 }] })),
    '{"chartType":"pie","series":[{"label":"a","value":1}]}',
    '{"chartType":"bar","series":[{"label":"a","value":1e999}]}',
  ])('refuses %s', (source) => {
    expect(readChart(source)).toBeNull();
  });
});

describe('drawChart', () => {
  it('writes values with their unit and keeps the words whole', () => {
    expect(chartValue(12, 'ms')).toBe('12 ms');
    expect(chartValue(33.333, '%')).toBe('33.33%');
    expect(chartLines(chart({ title: 'Speed', unit: 'ms', note: 'lower is better' }))).toEqual([
      'Speed',
      'Fast: 10 ms',
      'Slow: 5 ms',
      'lower is better',
    ]);
  });

  it('draws the longer bar for the larger value', () => {
    const bars = drawChart(chart()).shapes.flatMap((shape) =>
      shape.kind === 'rect' ? [shape.width] : [],
    );

    expect(bars).toEqual([184, 92]);
  });

  it('grows right-to-left bars from the right', () => {
    const rtl = chart({ series: [{ label: 'السرعة', value: 1 }] });
    const ends = drawChart(rtl).shapes.flatMap((shape) =>
      shape.kind === 'rect' ? [shape.x + shape.width] : [],
    );

    expect(ends).toEqual([CHART_WIDTH - 112]);
  });

  it('draws a ring of one whole slice without collapsing it', () => {
    const ring = drawChart(chart({ chartType: 'donut', series: [{ label: 'all', value: 4 }] }));

    expect(ring.shapes.filter((shape) => shape.kind === 'path')).toHaveLength(2);
  });

  it('cuts a long label and widens a chart with many columns', () => {
    const series = Array.from({ length: 10 }, (_, index) => ({
      label: `a very long model name ${String(index)}`,
      value: index,
    }));
    const picture = drawChart(chart({ chartType: 'line', series }));

    expect(picture.width).toBeGreaterThan(CHART_WIDTH);
    expect(JSON.stringify(picture.shapes)).toContain('…');
  });
});

describe('a chart fence in an answer', () => {
  it('is drawn between the words around it', () => {
    const parts = fence(JSON.stringify(chart()));

    expect(parts.map(({ kind }) => kind)).toEqual(['text', 'diagram', 'text']);
    expect(parts[1]).toMatchObject({ name: 'chart 2', description: ['Fast: 10', 'Slow: 5'] });
  });

  it('stays as code when it is not a chart', () => {
    expect(fence('{"oops":1}').map(({ kind }) => kind)).toContain('source');
  });
});

describe('the legend of a ring chart', () => {
  const legend = (labels: readonly string[]) => {
    const series = labels.map((name) => ({ label: name, value: 1 }));
    const { shapes } = drawChart(chart({ chartType: 'donut', series }));
    return {
      swatches: shapes.flatMap((shape) => (shape.kind === 'rect' ? [shape.x] : [])),
      words: shapes.flatMap((shape) => (shape.kind === 'text' ? [shape] : [])),
    };
  };

  it('lines every swatch up and starts the words beside it', () => {
    const { swatches, words } = legend(['a', 'a much longer label']);

    expect(new Set(swatches).size).toBe(1);
    expect(words.map((word) => [word.x, word.start])).toEqual([
      [24, 'ltr'],
      [24, 'ltr'],
    ]);
  });

  it('mirrors the column for right-to-left labels', () => {
    const { swatches, words } = legend(['السرعة', 'الذاكرة']);

    expect(new Set(swatches)).toEqual(new Set([CHART_WIDTH - 18]));
    expect(words.map((word) => word.start)).toEqual(['rtl', 'rtl']);
  });
});
