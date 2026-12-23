import { parseAnswerRichBlocks } from './answer-rich-blocks';
import { ANSWER_RICH_MAX_BLOCKS, ANSWER_RICH_TIME_LIMIT_MS } from './answer-rich-view.constants';
import { renderFlowchart } from './diagram-flowchart';
import { renderSequenceDiagram } from './diagram-sequence';
import { texToMath } from './tex-math';

import type { AnswerRichBlock, AnswerSegment } from './answer-rich-blocks.types';
import type {
  AnswerRichPart,
  AnswerRichViewOptions,
  AnswerRichWording,
} from './answer-rich-view.types';
import type { RenderedDiagram } from './diagram.types';

/**
 * Turns a finished answer into the parts the panel draws. An answer with no diagram and no formula
 * gives an empty list, which leaves it exactly as it is.
 */
export function answerRichParts(
  answer: string,
  options: AnswerRichViewOptions,
): readonly AnswerRichPart[] {
  const { richBlockCount, segments } = parseAnswerRichBlocks(answer);
  if (richBlockCount === 0) return [];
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
  return parts.every((part) => part.kind === 'text') ? [] : parts;
}

function drawBlock(block: AnswerRichBlock, wording: AnswerRichWording): AnswerRichPart | null {
  const { source } = block;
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
