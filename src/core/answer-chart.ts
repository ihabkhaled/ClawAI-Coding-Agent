import { z } from 'zod';

import {
  CHART_BAR_THICKNESS,
  CHART_DONUT_HOLE,
  CHART_DONUT_RADIUS,
  CHART_GAP,
  CHART_LABEL_COLUMN,
  CHART_LABEL_MAX_CHARS,
  CHART_MAX_POINTS,
  CHART_MAX_VALUE,
  CHART_PLOT_HEIGHT,
  CHART_POINT_SIZE,
  CHART_ROW_HEIGHT,
  CHART_SLOT_WIDTH,
  CHART_TEXT_MAX_CHARS,
  CHART_TONES,
  CHART_VALUE_COLUMN,
  CHART_WIDTH,
} from './answer-chart.constants';
import { boxShape, lineShape, num, textWidth } from './diagram-drawing';
import { hasRtlLetter, resolveTextDirection } from './text-direction';

import type { AnswerChart, AnswerChartPoint } from './answer-chart.types';
import type {
  DiagramPicture,
  DiagramPoint,
  DiagramShape,
  DiagramText,
  DiagramTone,
} from './diagram.types';

const text = z.string().trim().max(CHART_TEXT_MAX_CHARS).optional();

const chartSchema = z.object({
  chartType: z.enum(['bar', 'donut', 'hbar', 'line']),
  title: text,
  unit: z.string().trim().max(12).optional(),
  note: text,
  series: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(CHART_LABEL_MAX_CHARS),
        value: z.number().min(0).max(CHART_MAX_VALUE),
      }),
    )
    .min(1)
    .max(CHART_MAX_POINTS),
});

/** The chart a fence describes, or null when it is not one: it then stays as the code written. */
export function readChart(source: string): AnswerChart | null {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return null;
  }
  const parsed = chartSchema.safeParse(value);
  if (!parsed.success) return null;
  // A ring with nothing in it has no slices to draw.
  const empty = parsed.data.series.every((point) => point.value === 0);
  return parsed.data.chartType === 'donut' && empty ? null : parsed.data;
}

/** A value with its unit, in Latin digits; a percent sign sits against its number. */
export function chartValue(value: number, unit = ''): string {
  const written = String(Number.isInteger(value) ? value : Number(value.toFixed(2)));
  if (unit === '') return written;
  return unit === '%' ? `${written}%` : `${written} ${unit}`;
}

/**
 * "label: value" as one line. In a right-to-left line the value is isolated, or "25.5 ms" is painted
 * "ms 25.5"; the isolate takes its own side, so an Arabic unit still follows its number.
 */
function pointWords(label: string, value: string): string {
  return `${label}: ${hasRtlLetter(label) ? `\u2068${value}\u2069` : value}`;
}

/** The same chart in words, for people who do not see the picture. */
export function chartLines(chart: AnswerChart): readonly string[] {
  return [
    chart.title ?? '',
    ...chart.series.map((point) => pointWords(point.label, chartValue(point.value, chart.unit))),
    chart.note ?? '',
  ].filter((line) => line !== '');
}

/** Cuts a label to the room it has; the words list under the picture keeps it whole. */
function fitted(label: string, room: number): string {
  if (textWidth(label) <= room) return label;
  let kept = '';
  for (const character of label) {
    if (textWidth(`${kept}${character}…`) > room) break;
    kept += character;
  }
  return `${kept}…`;
}

function label(words: string, x: number, y: number): DiagramText {
  return { kind: 'text', text: words, x: Number(num(x)), y: Number(num(y)) };
}

function tone(index: number): DiagramTone {
  return `series-${String((index % CHART_TONES) + 1)}` as DiagramTone;
}

const largest = (series: readonly AnswerChartPoint[]): number =>
  Math.max(1e-12, ...series.map((point) => point.value));

/** Bars grow from the reading side: right-to-left labels mirror the picture, never the digits. */
function horizontalBars(chart: AnswerChart, mirrored: boolean): DiagramShape[] {
  const max = largest(chart.series);
  const room = CHART_WIDTH - CHART_LABEL_COLUMN - CHART_VALUE_COLUMN;
  const side = (x: number): number => (mirrored ? CHART_WIDTH - x : x);
  return chart.series.flatMap((point, index): DiagramShape[] => {
    const y = index * CHART_ROW_HEIGHT + CHART_ROW_HEIGHT / 2;
    const width = (point.value / max) * room;
    return [
      label(fitted(point.label, CHART_LABEL_COLUMN - CHART_GAP), side(CHART_LABEL_COLUMN / 2), y),
      boxShape(
        { x: side(CHART_LABEL_COLUMN + width / 2), y },
        { height: CHART_BAR_THICKNESS, width },
        'series-1',
        2,
      ),
      label(
        chartValue(point.value, chart.unit),
        side(CHART_LABEL_COLUMN + width + CHART_VALUE_COLUMN / 2),
        y,
      ),
    ];
  });
}

/** Vertical bars and lines share their slots: values above, labels below. */
function columns(chart: AnswerChart, mirrored: boolean): DiagramShape[] {
  const max = largest(chart.series);
  const width = Math.max(CHART_WIDTH, chart.series.length * CHART_SLOT_WIDTH);
  const slot = width / chart.series.length;
  const points: DiagramPoint[] = [];
  const shapes = chart.series.flatMap((point, index): DiagramShape[] => {
    const place = slot * index + slot / 2;
    const x = mirrored ? width - place : place;
    const height = (point.value / max) * CHART_PLOT_HEIGHT;
    const top = CHART_ROW_HEIGHT + CHART_PLOT_HEIGHT - height;
    points.push({ x, y: top });
    const mark =
      chart.chartType === 'line'
        ? boxShape({ x, y: top }, { height: CHART_POINT_SIZE, width: CHART_POINT_SIZE }, 'series-1')
        : boxShape({ x, y: top + height / 2 }, { height, width: slot * 0.6 }, 'series-1', 2);
    return [
      mark,
      label(chartValue(point.value, chart.unit), x, top - CHART_ROW_HEIGHT / 2),
      label(fitted(point.label, slot - CHART_GAP), x, CHART_PLOT_HEIGHT + CHART_ROW_HEIGHT * 1.5),
    ];
  });
  return chart.chartType === 'line' ? [lineShape(points, 'edge-thick'), ...shapes] : shapes;
}

function onCircle(center: DiagramPoint, radius: number, turn: number): string {
  const angle = turn * Math.PI * 2 - Math.PI / 2;
  return `${num(center.x + radius * Math.cos(angle))} ${num(center.y + radius * Math.sin(angle))}`;
}

/** One part of the ring, at most half a turn so that its arcs are never ambiguous. */
function arc(center: DiagramPoint, from: number, to: number, shade: DiagramTone): DiagramShape {
  const outer = num(CHART_DONUT_RADIUS);
  const inner = num(CHART_DONUT_HOLE);
  const d = [
    `M${onCircle(center, CHART_DONUT_RADIUS, from)}`,
    `A${outer} ${outer} 0 0 1 ${onCircle(center, CHART_DONUT_RADIUS, to)}`,
    `L${onCircle(center, CHART_DONUT_HOLE, to)}`,
    `A${inner} ${inner} 0 0 0 ${onCircle(center, CHART_DONUT_HOLE, from)}`,
    'Z',
  ].join(' ');
  return { d, kind: 'path', tone: shade };
}

function donut(chart: AnswerChart, mirrored: boolean): DiagramShape[] {
  const total = chart.series.reduce((sum, point) => sum + point.value, 0);
  const center = { x: CHART_WIDTH / 2, y: CHART_DONUT_RADIUS };
  let turned = 0;
  return chart.series.flatMap((point, index): DiagramShape[] => {
    const share = point.value / total;
    const from = turned;
    turned += share;
    const halves =
      share === 0
        ? []
        : [
            arc(center, from, from + share / 2, tone(index)),
            arc(center, from + share / 2, turned, tone(index)),
          ];
    const y = CHART_DONUT_RADIUS * 2 + CHART_ROW_HEIGHT * (index + 1);
    const words = fitted(
      pointWords(point.label, chartValue(point.value, chart.unit)),
      CHART_WIDTH - CHART_ROW_HEIGHT * 2,
    );
    // Swatches share one column and words start beside it: no width is estimated.
    const side = (x: number): number => (mirrored ? CHART_WIDTH - x : x);
    const swatch = { height: CHART_BAR_THICKNESS, width: CHART_BAR_THICKNESS };
    const x = side(CHART_BAR_THICKNESS);
    const start = side(CHART_BAR_THICKNESS * 2);
    // A left-to-right label keeps its own order inside a mirrored legend.
    const line = mirrored && !hasRtlLetter(point.label) ? `\u2068${words}\u2069` : words;
    return [
      ...halves,
      boxShape({ x, y }, swatch, tone(index), 2),
      { ...label(line, start, y), start: mirrored ? 'rtl' : 'ltr' },
    ];
  });
}

function heightOf(chart: AnswerChart): number {
  if (chart.chartType === 'hbar') return chart.series.length * CHART_ROW_HEIGHT;
  if (chart.chartType === 'donut') {
    return CHART_DONUT_RADIUS * 2 + CHART_ROW_HEIGHT * (chart.series.length + 1);
  }
  return CHART_PLOT_HEIGHT + CHART_ROW_HEIGHT * 2;
}

/** The chart as the same plain shapes a diagram uses: nothing new can reach the screen. */
export function drawChart(chart: AnswerChart): DiagramPicture {
  const mirrored =
    resolveTextDirection(chart.series.map((point) => point.label).join(' ')) === 'rtl';
  const shapes =
    chart.chartType === 'donut'
      ? donut(chart, mirrored)
      : chart.chartType === 'hbar'
        ? horizontalBars(chart, mirrored)
        : columns(chart, mirrored);
  const width =
    chart.chartType === 'bar' || chart.chartType === 'line'
      ? Math.max(CHART_WIDTH, chart.series.length * CHART_SLOT_WIDTH)
      : CHART_WIDTH;
  return { height: heightOf(chart), shapes, width, x: 0, y: 0 };
}
