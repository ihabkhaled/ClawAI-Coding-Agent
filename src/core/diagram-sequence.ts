import {
  boxShape,
  labelShapes,
  labelSize,
  lineShape,
  pictureBounds,
  textWidth,
  withArrowhead,
} from './diagram-drawing';
import { parseSequenceDiagram } from './diagram-sequence-parser';

import type { SequenceDiagram, SequenceEvent, SequenceHead } from './diagram-sequence.types';
import type { DiagramPoint, DiagramShape, RenderedDiagram } from './diagram.types';

const COLUMN_GAP = 24;
const LOOP_WIDTH = 28;
const NOTE_PADDING = 16;
const NOTE_OFFSET = 8;
const FRAME_INSET = 6;

type SequenceMessage = Extract<SequenceEvent, { kind: 'message' }>;
type SequenceNote = Extract<SequenceEvent, { kind: 'note' }>;

/** Room that must stay free between two columns. */
interface ColumnSpan {
  readonly from: number;
  readonly to: number;
  readonly width: number;
}

/** Draws a Mermaid sequence diagram, or returns `null` when it is outside the supported subset. */
export function renderSequenceDiagram(source: string): RenderedDiagram | null {
  const diagram = parseSequenceDiagram(source);
  if (diagram === null) return null;
  const nameAt = (column: number): string => diagram.participants[column]?.lines.join(' ') ?? '';
  return {
    connections: diagram.events.flatMap((event) =>
      event.kind === 'message'
        ? [{ from: nameAt(event.from), label: event.lines.join(' '), to: nameAt(event.to) }]
        : [],
    ),
    kind: 'sequence',
    names: diagram.participants.map((_, index) => nameAt(index)),
    picture: new SequencePainter(diagram).paint(),
    remarks: diagram.events.flatMap((event) => {
      if (event.kind === 'note') return [event.lines.join(' ')];
      return event.kind === 'frame-start' || event.kind === 'frame-split' ? [event.label] : [];
    }),
  };
}

/** Lays the columns out once, then walks the events from top to bottom. */
class SequencePainter {
  private readonly centers: readonly number[];
  private readonly shapes: DiagramShape[] = [];
  private readonly frames: {
    readonly depth: number;
    readonly top: number;
    readonly labels: { readonly y: number; readonly text: string }[];
    bottom: number;
  }[] = [];
  private readonly openFrames: number[] = [];
  private left: number;
  private right: number;
  private y = 0;

  constructor(private readonly diagram: SequenceDiagram) {
    this.centers = columnCenters(diagram);
    this.left = 0;
    this.right = 0;
  }

  paint(): RenderedDiagram['picture'] {
    const headers = this.paintHeaders();
    const top = this.y;
    this.y += 14;
    for (const event of this.diagram.events) this.paintEvent(event);
    const lifelines = this.centers.map((x) =>
      lineShape(
        [
          { x, y: top },
          { x, y: this.y },
        ],
        'lifeline',
      ),
    );
    const frames = this.paintFrames();
    return {
      ...pictureBounds(this.left, 0, this.right, this.y),
      shapes: [...lifelines, ...frames, ...this.shapes, ...headers],
    };
  }

  private include(left: number, right: number): void {
    this.left = Math.min(this.left, left);
    this.right = Math.max(this.right, right);
  }

  private center(column: number): number {
    return this.centers[column] ?? 0;
  }

  private paintHeaders(): DiagramShape[] {
    const sizes = this.diagram.participants.map(({ lines }) => labelSize(lines));
    const height = Math.max(...sizes.map((size) => size.height)) + 14;
    this.y = height;
    return this.diagram.participants.flatMap(({ lines }, column) => {
      const width = headerWidth(lines);
      const center = { x: this.center(column), y: height / 2 };
      this.include(center.x - width / 2, center.x + width / 2);
      return [boxShape(center, { height, width }, 'node', 3), ...labelShapes(lines, center)];
    });
  }

  private paintEvent(event: SequenceEvent): void {
    switch (event.kind) {
      case 'message':
        if (event.from === event.to) this.paintLoop(event);
        else this.paintMessage(event);
        break;
      case 'note':
        this.paintNote(event);
        break;
      case 'frame-start':
        this.y += 4;
        this.openFrames.push(this.frames.length);
        this.frames.push({
          bottom: this.y,
          depth: this.openFrames.length,
          labels: [],
          top: this.y,
        });
        this.labelFrame(event.label);
        break;
      case 'frame-split':
        this.labelFrame(event.label);
        break;
      case 'frame-end': {
        const frame = this.frames[this.openFrames.pop() ?? -1];
        if (frame !== undefined) frame.bottom = this.y;
        this.y += 12;
        break;
      }
    }
  }

  private labelFrame(text: string): void {
    this.frames[this.openFrames.at(-1) ?? -1]?.labels.push({ text, y: this.y });
    this.y += 28;
  }

  private paintMessage(event: SequenceMessage): void {
    const from = this.center(event.from);
    const to = this.center(event.to);
    const size = labelSize(event.lines);
    const label = { x: (from + to) / 2, y: this.y + size.height / 2 };
    if (size.width > 0) {
      this.shapes.push(
        boxShape(label, { height: size.height, width: size.width + 6 }, 'label-box'),
        ...labelShapes(event.lines, label),
      );
    }
    this.y += size.height + 6;
    this.shapes.push(
      ...messageLine(
        [
          { x: from, y: this.y },
          { x: to, y: this.y },
        ],
        event.head,
        event.dashed,
      ),
    );
    this.y += 14;
  }

  private paintLoop(event: SequenceMessage): void {
    const x = this.center(event.from);
    const size = labelSize(event.lines);
    const height = Math.max(size.height, 24);
    const reach = x + LOOP_WIDTH;
    this.shapes.push(
      ...messageLine(
        [
          { x, y: this.y + 2 },
          { x: reach, y: this.y + 2 },
          { x: reach, y: this.y + height },
          { x, y: this.y + height },
        ],
        event.head,
        event.dashed,
      ),
      ...labelShapes(event.lines, { x: reach + 6 + size.width / 2, y: this.y + 1 + height / 2 }),
    );
    this.include(x, reach + 6 + size.width);
    this.y += height + 14;
  }

  private paintNote(event: SequenceNote): void {
    const size = labelSize(event.lines);
    const span = this.center(event.last) - this.center(event.first);
    const width = Math.max(size.width + NOTE_PADDING, event.first === event.last ? 0 : span + 40);
    const height = size.height + 10;
    const middle = (this.center(event.first) + this.center(event.last)) / 2;
    const offset = { left: -width / 2 - NOTE_OFFSET, over: 0, right: width / 2 + NOTE_OFFSET };
    const center = { x: middle + offset[event.side], y: this.y + height / 2 };
    this.shapes.push(
      boxShape(center, { height, width }, 'note', 2),
      ...labelShapes(event.lines, center),
    );
    this.include(center.x - width / 2, center.x + width / 2);
    this.y += height + 12;
  }

  /** Last, because a frame is as wide as everything the diagram ended up holding. */
  private paintFrames(): DiagramShape[] {
    if (this.frames.length === 0) return [];
    const deepest = Math.max(...this.frames.map((frame) => frame.depth));
    const outerLeft = this.left - (deepest + 1) * FRAME_INSET;
    for (const { depth, labels } of this.frames) {
      for (const { text } of labels) {
        this.include(this.left, outerLeft + depth * FRAME_INSET * 2 + textWidth(text) + 24);
      }
    }
    const outerRight = this.right + (deepest + 1) * FRAME_INSET;
    this.include(outerLeft, outerRight);
    return this.frames.flatMap(({ bottom, depth, labels, top }) => {
      const left = outerLeft + (depth - 1) * FRAME_INSET;
      const right = outerRight - (depth - 1) * FRAME_INSET;
      const box = boxShape(
        { x: (left + right) / 2, y: (top + bottom) / 2 },
        { height: bottom - top, width: right - left },
        'frame',
        3,
      );
      return [box, ...labels.flatMap(({ text, y }) => frameLabel(text, y, top, left, right))];
    });
  }
}

function frameLabel(
  text: string,
  y: number,
  top: number,
  left: number,
  right: number,
): DiagramShape[] {
  const width = textWidth(text) + 12;
  const center = { x: left + width / 2 + 1, y: y + 11 };
  const divider = [
    { x: left, y },
    { x: right, y },
  ];
  return [
    ...(y === top ? [] : [lineShape(divider, 'frame')]),
    boxShape(center, { height: 18, width }, 'label-box'),
    ...labelShapes([text], center),
  ];
}

function headerWidth(lines: readonly string[]): number {
  return Math.max(labelSize(lines).width + 20, 56);
}

function messageLine(
  points: readonly DiagramPoint[],
  head: SequenceHead,
  dashed: boolean,
): DiagramShape[] {
  const tone = dashed ? 'edge-dotted' : 'edge';
  if (head === 'arrow') {
    const { head: arrow, line } = withArrowhead(points);
    return arrow === null ? [lineShape(line, tone)] : [lineShape(line, tone), arrow];
  }
  const tip = points.at(-1);
  const before = points.at(-2);
  if (head === 'none' || tip === undefined || before === undefined)
    return [lineShape(points, tone)];
  const back = tip.x > before.x ? -8 : 8;
  const mark =
    head === 'open'
      ? [[{ x: tip.x + back, y: tip.y - 4 }, tip, { x: tip.x + back, y: tip.y + 4 }]]
      : [
          [
            { x: tip.x + back - 4, y: tip.y - 4 },
            { x: tip.x + back + 4, y: tip.y + 4 },
          ],
          [
            { x: tip.x + back - 4, y: tip.y + 4 },
            { x: tip.x + back + 4, y: tip.y - 4 },
          ],
        ];
  return [lineShape(points, tone), ...mark.map((stroke) => lineShape(stroke, 'edge'))];
}

/** Places the columns left to right, each far enough for every label that has to fit before it. */
function columnCenters(diagram: SequenceDiagram): readonly number[] {
  const widths = diagram.participants.map(({ lines }) => headerWidth(lines));
  const spans = diagram.events.flatMap(eventSpans);
  const centers: number[] = [];
  widths.forEach((width, column) => {
    const previous = centers[column - 1];
    let center =
      previous === undefined
        ? width / 2
        : previous + ((widths[column - 1] ?? 0) + width) / 2 + COLUMN_GAP;
    for (const span of spans) {
      const start = centers[span.from];
      if (span.to === column && start !== undefined) center = Math.max(center, start + span.width);
    }
    centers.push(center);
  });
  return centers;
}

function eventSpans(event: SequenceEvent): readonly ColumnSpan[] {
  if (event.kind === 'message') {
    const { width } = labelSize(event.lines);
    return event.from === event.to
      ? [{ from: event.from, to: event.from + 1, width: LOOP_WIDTH + width + 18 }]
      : [
          {
            from: Math.min(event.from, event.to),
            to: Math.max(event.from, event.to),
            width: width + 30,
          },
        ];
  }
  return event.kind === 'note' ? noteSpans(event) : [];
}

function noteSpans(event: SequenceNote): readonly ColumnSpan[] {
  const width = labelSize(event.lines).width + NOTE_PADDING;
  const before = { from: event.first - 1, to: event.first };
  const after = { from: event.last, to: event.last + 1 };
  switch (event.side) {
    case 'left':
      return [{ ...before, width: width + NOTE_OFFSET * 2 }];
    case 'right':
      return [{ ...after, width: width + NOTE_OFFSET * 2 }];
    default: {
      const beyond = event.first === event.last ? width / 2 : 20;
      return [
        { ...before, width: beyond + NOTE_OFFSET },
        { ...after, width: beyond + NOTE_OFFSET },
        ...(event.first === event.last
          ? []
          : [{ from: event.first, to: event.last, width: width - 40 }]),
      ];
    }
  }
}
