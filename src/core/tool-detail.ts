import { diffHunks } from './edit-hunks';
import { cleanEditorText } from './editor-readers';
import { EDITOR_RAW_TEXT_CHARACTERS, HIDDEN_VALUE } from './editor-readers.constants';
import { privateList } from './private-files';
import { createPrivateGuard } from './private-files-guard';
import { SHIPPED_SECRET_STORE_RULES } from './private-files.constants';
import {
  ENV_SECRET_ASSIGNMENT,
  TOOL_DIFF_CONTEXT_LINES,
  TOOL_DIFF_LINE_CHARACTERS,
  TOOL_DIFF_LINES,
  TOOL_DIFF_OPERATIONS,
  TOOL_OUTPUT_CHARACTERS,
  TOOL_OUTPUT_LINES,
} from './tool-detail.constants';

import type { CommandOutput, DiffLine, DiffSource, EditDiff } from './tool-detail.types';

/**
 * What a timeline row can unfold into: the end of a command's output, or what
 * an edit changed. Both are untrusted and both go to a webview, so colour codes
 * are stripped, secrets masked and the size bounded here, on the host.
 */
export function commandOutput(structured: unknown): CommandOutput | undefined {
  if (typeof structured !== 'object' || structured === null) return undefined;
  const { stdout, stderr, background, truncated } = structured as Record<string, unknown>;
  if (background === true) return { output: '', truncated: false, background: true };
  const raw = [stdout, stderr]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join('\n');
  if (raw.length === 0) return undefined;
  // Masked whole, then cut. A cut made to bound the work drops the line it split:
  // that line may have lost the name that says its value is a secret.
  const oversized = raw.length > EDITOR_RAW_TEXT_CHARACTERS;
  const tail = raw.slice(-EDITOR_RAW_TEXT_CHARACTERS);
  const firstBreak = tail.indexOf('\n');
  const whole = firstBreak < 0 ? '' : tail.slice(firstBreak + 1);
  const safe = masked(oversized ? whole : raw);
  const lines = safe.slice(-TOOL_OUTPUT_CHARACTERS).trimEnd().split('\n');
  return {
    output: lines.slice(-TOOL_OUTPUT_LINES).join('\n'),
    truncated:
      truncated === true ||
      oversized ||
      safe.length > TOOL_OUTPUT_CHARACTERS ||
      lines.length > TOOL_OUTPUT_LINES,
    background: false,
  };
}

const secretStores = createPrivateGuard(
  { listsIn: () => [] },
  privateList('secret stores', '', SHIPPED_SECRET_STORE_RULES, 'ignore-file'),
);

interface Sides {
  readonly path: string;
  readonly before: string;
  readonly after: string;
}

function sidesOf({ operation, before, afterText }: DiffSource): Sides | undefined {
  if (!TOOL_DIFF_OPERATIONS.includes(operation.kind)) return undefined;
  const old = before.kind === 'missing' ? '' : before.text;
  const next = operation.kind === 'delete' ? '' : afterText;
  if (old === undefined || next === undefined) return undefined;
  return { path: operation.path, before: old, after: next };
}

function diffLine(sign: DiffLine['sign'], line: string): DiffLine {
  return { sign, text: line.replace(/\r?\n$/u, '').slice(0, TOOL_DIFF_LINE_CHARACTERS) };
}

/** The changed lines of one file with a little around them, from already masked text. */
function fileLines(before: string, after: string): DiffLine[] {
  const old = before.split('\n');
  const lines: DiffLine[] = [];
  let shown = 0;
  const context = (from: number, to: number): void => {
    for (const line of old.slice(Math.max(from, shown), to)) lines.push(diffLine(' ', line));
  };
  const hunks = diffHunks(before, after);
  for (const [index, hunk] of hunks.entries()) {
    const end = hunk.beforeStart + hunk.beforeLines.length;
    context(hunk.beforeStart - TOOL_DIFF_CONTEXT_LINES, hunk.beforeStart);
    lines.push(...hunk.beforeLines.map((line) => diffLine('-', line)));
    lines.push(...hunk.afterLines.map((line) => diffLine('+', line)));
    shown = end;
    const next = hunks[index + 1]?.beforeStart ?? old.length;
    const stop = Math.min(
      end + TOOL_DIFF_CONTEXT_LINES,
      next,
      old.at(-1) === '' ? old.length - 1 : old.length,
    );
    context(end, stop);
    shown = Math.max(end, stop);
  }
  return lines;
}

function masked(text: string): string {
  return cleanEditorText(text, EDITOR_RAW_TEXT_CHARACTERS).text.replace(
    ENV_SECRET_ASSIGNMENT,
    `$1${HIDDEN_VALUE}`,
  );
}

/** Whether this text may be shown: not a private file, and small enough to be masked whole. */
function mayShow({ path, before, after }: Sides, isPrivate: (path: string) => boolean): boolean {
  if (secretStores.exclusionOf(path) !== undefined || isPrivate(path)) return false;
  return Math.max(before.length, after.length) <= EDITOR_RAW_TEXT_CHARACTERS;
}

export function editDiff(
  prepared: readonly DiffSource[],
  /** True for a file the person's exclude setting or an ignore file keeps private. */
  isPrivate: (path: string) => boolean = () => false,
): EditDiff | undefined {
  const files = prepared.map(sidesOf).filter((sides) => sides !== undefined);
  if (files.length === 0) return undefined;
  let added = 0;
  let removed = 0;
  const lines: DiffLine[] = [];
  for (const file of files) {
    // Counted on the real text: two different secrets mask to the same line.
    for (const hunk of diffHunks(file.before, file.after)) {
      added += hunk.afterLines.length;
      removed += hunk.beforeLines.length;
    }
    if (lines.length > TOOL_DIFF_LINES || !mayShow(file, isPrivate)) continue;
    if (files.length > 1) lines.push(diffLine('@', file.path));
    lines.push(...fileLines(masked(file.before), masked(file.after)));
  }
  return {
    added,
    removed,
    lines: lines.slice(0, TOOL_DIFF_LINES),
    truncated: lines.length > TOOL_DIFF_LINES,
  };
}
