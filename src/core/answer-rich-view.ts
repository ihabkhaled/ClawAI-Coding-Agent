import { chartLines, drawChart, readChart } from './answer-chart';
import { directedParts } from './answer-direction';
import { markdownParts } from './answer-markdown';
import { MARKDOWN_PATTERN, PLACEHOLDER_MARK } from './answer-markdown.constants';
import { parseAnswerRichBlocks } from './answer-rich-blocks';
import { ANSWER_RICH_MAX_BLOCKS, ANSWER_RICH_TIME_LIMIT_MS } from './answer-rich-view.constants';
import { renderFlowchart } from './diagram-flowchart';
import { renderSequenceDiagram } from './diagram-sequence';
import { texToMath } from './tex-math';
import { hasRtlLetter } from './text-direction';

/** True while the last line of the text so far is a table row. */
const TABLE_ROW_SO_FAR_PATTERN = /(?:^|\n) {0,3}\|[^\n]*$/u;

import type { AnswerRichBlock, AnswerSegment } from './answer-rich-blocks.types';
import type {
  AnswerRichPart,
  AnswerRichViewOptions,
  AnswerRichWording,
} from './answer-rich-view.types';
import type { RenderedDiagram } from './diagram.types';

/**
 * Turns a finished answer into the parts the panel draws. An answer with no Markdown, link, diagram,
 * formula or right-to-left letter gives an empty list, which leaves it exactly as it is.
 */
export function answerRichParts(
  answer: string,
  options: AnswerRichViewOptions,
): readonly AnswerRichPart[] {
  const clean = answer.replaceAll(PLACEHOLDER_MARK, '');
  const { richBlockCount, segments } = parseAnswerRichBlocks(clean);
  // Right-to-left words are laid out too: every block then takes the direction of its own words.
  const laidOut = segments.some(
    (segment) =>
      segment.kind === 'text' &&
      (MARKDOWN_PATTERN.test(segment.text) || hasRtlLetter(segment.text)),
  );
  if (richBlockCount === 0 && !laidOut) return [];
  const deadline = options.now() + ANSWER_RICH_TIME_LIMIT_MS;
  let drawn = 0;
  const parts = segments.map((segment, index): AnswerRichPart => {
    if (segment.kind === 'text') {
      return { kind: 'text', text: trimAroundBlocks(segment.text, segments, index) };
    }
    drawn += 1;
    const allowed = drawn <= ANSWER_RICH_MAX_BLOCKS && options.now() < deadline;
    return (allowed ? drawBlock(segment, options.wording) : null) ?? plainBlock(segment);
  });
  if (laidOut) return directedParts(markdownLayout(segments, parts));
  return parts.every((part) => part.kind === 'text') ? [] : parts;
}

/** Holds every drawn block out as a placeholder, lays the Markdown out, and puts them back. */
function markdownLayout(
  segments: readonly AnswerSegment[],
  parts: readonly AnswerRichPart[],
): readonly AnswerRichPart[] {
  let text = '';
  for (const [index, segment] of segments.entries()) {
    if (segment.kind === 'text') {
      text += segment.text;
      continue;
    }
    const held = `${PLACEHOLDER_MARK}${String(index)}${PLACEHOLDER_MARK}`;
    // Lines of its own would cut a table row in two.
    const inline = segment.kind === 'math-inline' || TABLE_ROW_SO_FAR_PATTERN.test(text);
    text += inline ? held : `\n${held}\n`;
  }
  return markdownParts(text, parts, segments.map(written));
}

/** A held block as it was typed, for where it lands inside code or a table. */
function written(segment: AnswerSegment): string {
  if (segment.kind === 'text') return segment.text;
  if (segment.kind === 'math-inline') return `\\(${segment.source}\\)`;
  return segment.kind === 'math-block' ? `$$${segment.source}$$` : segment.source;
}

function drawBlock(block: AnswerRichBlock, wording: AnswerRichWording): AnswerRichPart | null {
  const { source } = block;
  if (block.kind === 'chart') return chartPart(source, wording);
  if (block.kind === 'mermaid') {
    const diagram = renderFlowchart(source) ?? renderSequenceDiagram(source);
    return diagram === null
      ? null
      : {
          description: describeDiagram(diagram, wording),
          kind: 'diagram',
          name: diagramName(diagram, wording),
          picture: diagram.picture,
          source,
        };
  }
  const display = block.kind === 'math-block';
  const nodes = texToMath(source, display);
  return nodes === null ? null : { display, kind: 'math', nodes, source: source.trim() };
}

/** A chart is drawn as a picture with the same words underneath as a diagram has. */
function chartPart(source: string, wording: AnswerRichWording): AnswerRichPart | null {
  const chart = readChart(source);
  return chart === null
    ? null
    : {
        description: chartLines(chart),
        kind: 'diagram',
        name: chart.title ?? wording.chartName(chart.series.length),
        picture: drawChart(chart),
        source,
      };
}

/** A formula inside a sentence goes back into the sentence; everything else becomes a code block. */
function plainBlock(block: AnswerRichBlock): AnswerRichPart {
  return block.kind === 'math-inline'
    ? { kind: 'text', text: `\\(${block.source}\\)` }
    : { kind: 'source', source: block.source.replace(/^\r?\n/u, '').trimEnd() };
}

function diagramName(diagram: RenderedDiagram, wording: AnswerRichWording): string {
  const name = diagram.kind === 'flowchart' ? wording.flowchartName : wording.sequenceName;
  return name(diagram.names.length, diagram.connections.length);
}

function describeDiagram(diagram: RenderedDiagram, wording: AnswerRichWording): readonly string[] {
  return [
    ...diagram.names,
    ...diagram.connections.map(({ from, label, to }) =>
      label === '' ? wording.connection(from, to) : wording.labelledConnection(from, to, label),
    ),
    ...diagram.remarks,
  ];
}

/** A block already starts on its own line, so the line breaks that held it apart are dropped. */
function trimAroundBlocks(text: string, segments: readonly AnswerSegment[], index: number): string {
  const standsAlone = (segment: AnswerSegment | undefined): boolean =>
    segment !== undefined && segment.kind !== 'text' && segment.kind !== 'math-inline';
  const start = standsAlone(segments[index - 1]) ? text.replace(/^\r?\n/u, '') : text;
  return standsAlone(segments[index + 1]) ? start.replace(/\r?\n[ \t]*$/u, '') : start;
}
