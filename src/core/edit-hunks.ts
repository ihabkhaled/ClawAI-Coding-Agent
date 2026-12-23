import { MAX_DIFF_DISTANCE } from './edit-hunks.constants';

import type { EditHunk } from './edit-hunks.types';

interface EditStep {
  readonly beforeIndex: number;
  readonly afterIndex: number;
  readonly inserts: boolean;
}

interface LineBlock {
  readonly beforeStart: number;
  beforeEnd: number;
  readonly afterStart: number;
  afterEnd: number;
}

/** Splits text into lines that keep their terminator, so joining them returns the exact text. */
export function splitLines(text: string): string[] {
  const lines: string[] = [];
  let start = 0;
  while (start < text.length) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline + 1;
    lines.push(text.slice(start, end));
    start = end;
  }
  return lines;
}

/**
 * Gives a proposal the line endings of the file it changes.
 *
 * VS Code writes an edit with the document's own endings whatever the proposal
 * uses, so a proposal left in the other style would differ on every line and
 * would never equal what was written, which breaks undo. A file that mixes
 * both, or has no line ending yet, decides nothing.
 */
export function alignLineEndings(before: string, after: string): string {
  const total = before.split('\n').length - 1;
  if (total === 0) return after;
  const windows = before.split('\r\n').length - 1;
  if (windows !== 0 && windows !== total) return after;
  const unix = after.replaceAll('\r\n', '\n');
  return windows === 0 ? unix : unix.replaceAll('\n', '\r\n');
}

function internLines(lines: readonly string[], known: Map<string, number>): Int32Array {
  return Int32Array.from(lines, (line) => {
    const id = known.get(line) ?? known.size;
    known.set(line, id);
    return id;
  });
}

function stepsDown(frontier: Int32Array, center: number, diagonal: number, distance: number) {
  if (diagonal === -distance) return true;
  if (diagonal === distance) return false;
  return (frontier[center + diagonal - 1] ?? 0) < (frontier[center + diagonal + 1] ?? 0);
}

function backtrack(trace: readonly Int32Array[], beforeEnd: number, afterEnd: number): EditStep[] {
  const steps: EditStep[] = [];
  let x = beforeEnd;
  let y = afterEnd;
  for (let distance = trace.length - 1; distance > 0; distance -= 1) {
    const frontier = trace[distance] ?? new Int32Array();
    const diagonal = x - y;
    const inserts = stepsDown(frontier, distance, diagonal, distance);
    const previous = inserts ? diagonal + 1 : diagonal - 1;
    x = frontier[distance + previous] ?? 0;
    y = x - previous;
    steps.push({ beforeIndex: x, afterIndex: y, inserts });
  }
  return steps.reverse();
}

/** Myers' shortest edit script, or `undefined` when the texts differ too much to be worth it. */
function shortestEdit(before: Int32Array, after: Int32Array): EditStep[] | undefined {
  const limit = Math.min(before.length + after.length, MAX_DIFF_DISTANCE);
  const center = limit + 1;
  const frontier = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];
  for (let distance = 0; distance <= limit; distance += 1) {
    trace.push(frontier.slice(center - distance, center + distance + 1));
    for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
      let x = stepsDown(frontier, center, diagonal, distance)
        ? (frontier[center + diagonal + 1] ?? 0)
        : (frontier[center + diagonal - 1] ?? 0) + 1;
      while (
        x < before.length &&
        x - diagonal < after.length &&
        before[x] === after[x - diagonal]
      ) {
        x += 1;
      }
      frontier[center + diagonal] = x;
      if (x >= before.length && x - diagonal >= after.length) {
        return backtrack(trace, before.length, after.length);
      }
    }
  }
  return undefined;
}

function groupSteps(steps: readonly EditStep[]): LineBlock[] {
  const blocks: LineBlock[] = [];
  for (const step of steps) {
    let block = blocks.at(-1);
    if (block?.beforeEnd !== step.beforeIndex || block.afterEnd !== step.afterIndex) {
      block = {
        beforeStart: step.beforeIndex,
        beforeEnd: step.beforeIndex,
        afterStart: step.afterIndex,
        afterEnd: step.afterIndex,
      };
      blocks.push(block);
    }
    if (step.inserts) block.afterEnd += 1;
    else block.beforeEnd += 1;
  }
  return blocks;
}

function commonPrefix(before: readonly string[], after: readonly string[]): number {
  const limit = Math.min(before.length, after.length);
  let length = 0;
  while (length < limit && before[length] === after[length]) length += 1;
  return length;
}

function commonSuffix(before: readonly string[], after: readonly string[], prefix: number): number {
  const limit = Math.min(before.length, after.length) - prefix;
  let length = 0;
  while (length < limit && before.at(-1 - length) === after.at(-1 - length)) length += 1;
  return length;
}

/** The whole file as one change. */
export function wholeFileHunk(before: string, after: string): EditHunk {
  return { beforeStart: 0, beforeLines: splitLines(before), afterLines: splitLines(after) };
}

/** Every separate changed block, in file order. Two blocks always have an unchanged line between them. */
export function diffHunks(before: string, after: string): EditHunk[] {
  if (before === after) return [];
  const beforeLines = splitLines(before);
  const afterLines = splitLines(after);
  const prefix = commonPrefix(beforeLines, afterLines);
  const suffix = commonSuffix(beforeLines, afterLines, prefix);
  const beforeMiddle = beforeLines.slice(prefix, beforeLines.length - suffix);
  const afterMiddle = afterLines.slice(prefix, afterLines.length - suffix);
  const known = new Map<string, number>();
  const steps = shortestEdit(internLines(beforeMiddle, known), internLines(afterMiddle, known));
  if (steps === undefined) {
    return [{ beforeStart: prefix, beforeLines: beforeMiddle, afterLines: afterMiddle }];
  }
  return groupSteps(steps).map((block) => ({
    beforeStart: prefix + block.beforeStart,
    beforeLines: beforeMiddle.slice(block.beforeStart, block.beforeEnd),
    afterLines: afterMiddle.slice(block.afterStart, block.afterEnd),
  }));
}

/** The text with only the accepted hunks in it. `hunks` must be in file order. */
export function rebuildText(
  before: string,
  hunks: readonly EditHunk[],
  isRejected: (hunk: EditHunk) => boolean,
): string {
  const lines = splitLines(before);
  const parts: string[] = [];
  let cursor = 0;
  for (const hunk of hunks) {
    parts.push(lines.slice(cursor, hunk.beforeStart).join(''));
    parts.push((isRejected(hunk) ? hunk.beforeLines : hunk.afterLines).join(''));
    cursor = hunk.beforeStart + hunk.beforeLines.length;
  }
  parts.push(lines.slice(cursor).join(''));
  return parts.join('');
}

export function isSameHunk(left: EditHunk, right: EditHunk): boolean {
  return (
    left.beforeStart === right.beforeStart &&
    left.beforeLines.length === right.beforeLines.length &&
    left.afterLines.length === right.afterLines.length &&
    left.afterLines.every((line, index) => line === right.afterLines[index])
  );
}
