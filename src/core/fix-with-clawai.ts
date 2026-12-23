import { neutralizeHiddenCharacters } from './external-text';
import {
  FIX_WITH_CLAWAI_MESSAGE_LIMIT,
  FIX_WITH_CLAWAI_UNTRUSTED_DATA_HEADER,
} from './fix-with-clawai.constants';
import { redactText } from './redaction';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type {
  FixRunRange,
  FixRunRequest,
  FixWithClawAiDiagnosticInput,
  FixWithClawAiInput,
  FixWithClawAiResult,
} from './fix-with-clawai.types';

function rangeOf(input: FixWithClawAiInput): FixRunRange {
  if (input.kind === 'diagnostic') {
    return {
      startLine: input.line,
      startColumn: input.column,
      endLine: input.endLine ?? input.line,
      endColumn: input.endColumn ?? input.column,
    };
  }
  const line = input.line ?? 1;
  return { startLine: line, startColumn: 1, endLine: line, endColumn: 1 };
}

function analyzerOf(input: FixWithClawAiDiagnosticInput): string {
  const parts = [input.source, input.code].filter((part) => part !== undefined && part !== '');
  return parts.length === 0 ? '' : ` (${parts.join(' ')})`;
}

function promptFor(input: FixWithClawAiInput): string {
  if (input.kind === 'diagnostic') {
    const where = `${input.path}:${String(input.line)}:${String(input.column)}`;
    return `${where}${analyzerOf(input)} — ${input.message}`;
  }
  return `${input.testName} (${input.path}) — ${input.message}`;
}

/**
 * Every line quoted, so no line of the text can look like the end of it.
 *
 * A closing tag could be written inside the text itself; a marker in front of
 * each line cannot be escaped from. Secrets are masked and invisible
 * characters are shown first, because a test failure can print either.
 */
function quoteUntrusted(text: string): string {
  return neutralizeHiddenCharacters(text)
    .text.split(/\r\n|[\n\r\u2028\u2029]/u)
    .map((line) => `> ${line}`)
    .join('\n');
}

/**
 * Turns a diagnostic or a failed test into a fix run request: the file, the
 * range to open it at, and a prompt that quotes the editor's own text.
 *
 * Two refusals happen here, before anything reaches a run. A path outside the
 * workspace, or one that is absolute or escapes it with `..`, is refused
 * rather than resolved — the same boundary `selectDiagnostics` already
 * enforces for reading problems applies to acting on them. An empty message
 * is refused because a fix run with nothing to fix is not a fix run.
 *
 * The prompt always carries the untrusted-data header above the quoted text,
 * never folded into it: a diagnostic message or test failure is text a
 * compiler or test runner produced from the workspace's own files, and
 * nothing here is run as an instruction.
 */
export function buildFixRunRequest(input: FixWithClawAiInput): FixWithClawAiResult {
  const path = normalizeWorkspacePath(input.path);
  if (!isSafeRelativeWorkspacePath(path)) return { ok: false, refusal: 'unsafe-path' };

  if (input.message.trim().length === 0) return { ok: false, refusal: 'empty-message' };

  // Redacted before the cut: half a secret no longer looks like one.
  const capped = redactText(promptFor(input).trim()).slice(0, FIX_WITH_CLAWAI_MESSAGE_LIMIT);
  const message = `${FIX_WITH_CLAWAI_UNTRUSTED_DATA_HEADER}\n\n${quoteUntrusted(capped)}`;

  return { ok: true, request: { path, range: rangeOf(input), message } };
}

/**
 * The whole prompt of a fix run: what to do and where, then the quoted text.
 *
 * The path is written as a JSON string because a file name is repository
 * content too, and on some systems it may contain a line break.
 */
export function fixRunPrompt(request: FixRunRequest): string {
  const { startLine, endLine } = request.range;
  const lines =
    startLine === endLine
      ? `line ${String(startLine)}`
      : `lines ${String(startLine)} to ${String(endLine)}`;
  return [
    `Fix the problem reported in ${JSON.stringify(request.path)}, ${lines}.`,
    'Read the file first, fix the cause with the smallest change, then check the result.',
    '',
    request.message,
  ].join('\n');
}
