import {
  DIAGRAM_ARROW_HALF_WIDTH,
  DIAGRAM_ARROW_LENGTH,
  DIAGRAM_CAPITAL_WIDTH,
  DIAGRAM_CHAR_WIDTH,
  DIAGRAM_LINE_HEIGHT,
  DIAGRAM_MARGIN,
  DIAGRAM_WIDE_CHAR_WIDTH,
  DIAGRAM_WRAP_WIDTH,
} from './diagram.constants';

import type { DiagramPoint, DiagramShape, DiagramSize, DiagramTone } from './diagram.types';

/** The scripts whose characters fill a full square: CJK, Hangul, kana, and emoji. */
const WIDE_CHARACTER_START = 0x1100;

/** An estimate: the host has no font to measure with, so it errs on the wide side. */
export function textWidth(line: string): number {
  let width = 0;
  for (const character of line) {
    if ((character.codePointAt(0) ?? 0) >= WIDE_CHARACTER_START) width += DIAGRAM_WIDE_CHAR_WIDTH;
    else width += /[A-Z@%&]/u.test(character) ? DIAGRAM_CAPITAL_WIDTH : DIAGRAM_CHAR_WIDTH;
  }
  return width;
}

/** Splits a label at `<br>` and wraps long lines at spaces; a word that never ends is cut. */
export function wrapLabel(label: string): readonly string[] {
  return label.split(/<br ?\/?>/iu).flatMap((line) => wrapLine(line.trim()));
}

function wrapLine(line: string): readonly string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of line.split(/\s+/u).flatMap(cutWord)) {
    const joined = current === '' ? word : `${current} ${word}`;
    if (current !== '' && textWidth(joined) > DIAGRAM_WRAP_WIDTH) {
      lines.push(current);
      current = word;
    } else {
      current = joined;
    }
  }
  return [...lines, current];
}

function cutWord(word: string): readonly string[] {
  const pieces: string[] = [];
  let current = '';
  for (const character of word) {
    if (textWidth(current + character) > DIAGRAM_WRAP_WIDTH) {
      pieces.push(current);
      current = '';
    }
    current += character;
  }
  return [...pieces, current];
}

export function labelSize(lines: readonly string[]): DiagramSize {
  return {
    height: lines.length * DIAGRAM_LINE_HEIGHT,
    width: Math.max(0, ...lines.map(textWidth)),
  };
}

/** One text shape per line, centred on the point. */
export function labelShapes(lines: readonly string[], center: DiagramPoint): DiagramShape[] {
  const top = center.y - ((lines.length - 1) * DIAGRAM_LINE_HEIGHT) / 2;
  return lines.flatMap<DiagramShape>((text, index) =>
    text === ''
      ? []
      : [{ kind: 'text', text, x: round(center.x), y: round(top + index * DIAGRAM_LINE_HEIGHT) }],
  );
}

export function boxShape(
  center: DiagramPoint,
  size: DiagramSize,
  tone: DiagramTone,
  radius = 0,
): DiagramShape {
  return {
    height: round(size.height),
    kind: 'rect',
    radius: round(radius),
    tone,
    width: round(size.width),
    x: round(center.x - size.width / 2),
    y: round(center.y - size.height / 2),
  };
}

export function polygonShape(points: readonly DiagramPoint[], tone: DiagramTone): DiagramShape {
  return {
    kind: 'polygon',
    points: points.map((point) => `${num(point.x)},${num(point.y)}`).join(' '),
    tone,
  };
}

export function lineShape(points: readonly DiagramPoint[], tone: DiagramTone): DiagramShape {
  const steps = points.map(
    (point, index) => `${index === 0 ? 'M' : 'L'}${num(point.x)} ${num(point.y)}`,
  );
  return { d: steps.join(' '), kind: 'path', tone };
}

/** Shortens the line so it ends at the base of the arrowhead, and returns that arrowhead. */
export function withArrowhead(points: readonly DiagramPoint[]): {
  readonly line: readonly DiagramPoint[];
  readonly head: DiagramShape | null;
} {
  const tip = points.at(-1);
  const before = points.at(-2);
  if (tip === undefined || before === undefined) return { head: null, line: points };
  const length = Math.hypot(tip.x - before.x, tip.y - before.y);
  if (length === 0) return { head: null, line: points };
  const along = { x: (tip.x - before.x) / length, y: (tip.y - before.y) / length };
  const base = {
    x: tip.x - along.x * DIAGRAM_ARROW_LENGTH,
    y: tip.y - along.y * DIAGRAM_ARROW_LENGTH,
  };
  const across = { x: -along.y * DIAGRAM_ARROW_HALF_WIDTH, y: along.x * DIAGRAM_ARROW_HALF_WIDTH };
  const head = polygonShape(
    [
      tip,
      { x: base.x + across.x, y: base.y + across.y },
      { x: base.x - across.x, y: base.y - across.y },
    ],
    'arrow',
  );
  return { head, line: [...points.slice(0, -1), base] };
}

export function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function num(value: number): string {
  return String(round(value));
}

/** The picture's frame around the outermost edges of its content. */
export function pictureBounds(
  left: number,
  top: number,
  right: number,
  bottom: number,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  return {
    height: round(bottom - top + DIAGRAM_MARGIN * 2),
    width: round(right - left + DIAGRAM_MARGIN * 2),
    x: round(left - DIAGRAM_MARGIN),
    y: round(top - DIAGRAM_MARGIN),
  };
}
