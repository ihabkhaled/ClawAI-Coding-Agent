import {
  FIX_WITH_CLAWAI_MESSAGE_LIMIT,
  FIX_WITH_CLAWAI_UNTRUSTED_DATA_HEADER,
} from './fix-with-clawai.constants';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type { FixRunRange, FixWithClawAiInput, FixWithClawAiResult } from './fix-with-clawai.types';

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

function promptFor(input: FixWithClawAiInput): string {
  if (input.kind === 'diagnostic') {
    const where = `${input.path}:${String(input.line)}:${String(input.column)}`;
    const from = input.source === undefined ? '' : ` (${input.source})`;
    return `${where}${from} — ${input.message}`;
  }
  return `${input.testName} (${input.path}) — ${input.message}`;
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

  const capped = promptFor(input).trim().slice(0, FIX_WITH_CLAWAI_MESSAGE_LIMIT);
  const message = `${FIX_WITH_CLAWAI_UNTRUSTED_DATA_HEADER}\n\n${capped}`;

  return { ok: true, request: { path, range: rangeOf(input), message } };
}
