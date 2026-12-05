import {
  CONFLICT_BASE_MARKER,
  CONFLICT_END_MARKER,
  CONFLICT_MID_MARKER,
  CONFLICT_START_MARKER,
  MAX_CONFLICT_FILE_SIZE_BYTES,
  MAX_CONFLICT_HUNKS_PER_FILE,
} from './merge-conflict.constants';

import type {
  ConflictHunk,
  ConflictMarkerSection,
  ConflictParseFailure,
  ConflictParseFailureReason,
  ConflictParseResult,
  ConflictProposal,
} from './merge-conflict.types';

function failure(
  filePath: string,
  reason: ConflictParseFailureReason,
  line?: number,
): ConflictParseFailure {
  return { ok: false, filePath, reason, ...(line === undefined ? {} : { line }) };
}

/** A NUL byte anywhere is enough: text source files never contain one. */
function isBinary(content: string): boolean {
  return content.includes('\u0000');
}

type HunkParseResult =
  | { readonly ok: true; readonly hunk: ConflictHunk; readonly nextIndex: number }
  | ConflictParseFailure;

interface HunkSections {
  readonly oursLabel: string;
  readonly oursLines: readonly string[];
  readonly baseLines: readonly string[];
  readonly theirsLines: readonly string[];
  readonly hadBase: boolean;
}

function pushToSection(
  section: ConflictMarkerSection,
  line: string,
  sections: { oursLines: string[]; baseLines: string[]; theirsLines: string[] },
): void {
  if (section === 'ours') sections.oursLines.push(line);
  else if (section === 'base') sections.baseLines.push(line);
  else sections.theirsLines.push(line);
}

function buildHunk(
  filePath: string,
  startIndex: number,
  endIndex: number,
  theirsLabel: string,
  sections: HunkSections,
): ConflictHunk {
  return {
    id: `${filePath}#${String(startIndex + 1)}`,
    filePath,
    startLine: startIndex + 1,
    endLine: endIndex + 1,
    oursLabel: sections.oursLabel,
    theirsLabel,
    ours: sections.oursLines.join('\n'),
    ...(sections.hadBase ? { base: sections.baseLines.join('\n') } : {}),
    theirs: sections.theirsLines.join('\n'),
  };
}

function parseHunk(
  filePath: string,
  lines: readonly string[],
  startIndex: number,
): HunkParseResult {
  const oursLabel = (lines[startIndex] ?? '').slice(CONFLICT_START_MARKER.length).trim();
  const oursLines: string[] = [];
  const baseLines: string[] = [];
  const theirsLines: string[] = [];
  const mutableSections = { oursLines, baseLines, theirsLines };
  let section: ConflictMarkerSection = 'ours';
  let hadBase = false;

  for (let cursor = startIndex + 1; cursor < lines.length; cursor += 1) {
    const line = lines[cursor] ?? '';
    if (line.startsWith(CONFLICT_START_MARKER)) {
      return failure(filePath, 'nested-marker', cursor + 1);
    }
    if (line.startsWith(CONFLICT_BASE_MARKER) && section === 'ours') {
      section = 'base';
      hadBase = true;
      continue;
    }
    if (line.startsWith(CONFLICT_MID_MARKER) && section !== 'theirs') {
      section = 'theirs';
      continue;
    }
    if (line.startsWith(CONFLICT_END_MARKER)) {
      const theirsLabel = line.slice(CONFLICT_END_MARKER.length).trim();
      const hunk = buildHunk(filePath, startIndex, cursor, theirsLabel, {
        oursLabel,
        oursLines,
        baseLines,
        theirsLines,
        hadBase,
      });
      return { ok: true, hunk, nextIndex: cursor + 1 };
    }
    pushToSection(section, line, mutableSections);
  }
  return failure(filePath, 'unterminated-marker', startIndex + 1);
}

/**
 * Parses `<<<<<<<` / `|||||||` / `=======` / `>>>>>>>` conflict markers out of
 * one file's text.
 *
 * Pure: no `vscode` import, no I/O. Refuses binary content, an oversized
 * file, an unterminated or nested marker, and a marker with no opening
 * `<<<<<<<` of its own, rather than guess at a malformed conflict.
 */
export function parseConflictMarkers(filePath: string, content: string): ConflictParseResult {
  if (Buffer.byteLength(content, 'utf8') > MAX_CONFLICT_FILE_SIZE_BYTES) {
    return failure(filePath, 'too-large');
  }
  if (isBinary(content)) {
    return failure(filePath, 'binary');
  }
  const lines = content.split('\n');
  const hunks: ConflictHunk[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (line.startsWith(CONFLICT_START_MARKER)) {
      const result = parseHunk(filePath, lines, index);
      if (!result.ok) return result;
      hunks.push(result.hunk);
      if (hunks.length > MAX_CONFLICT_HUNKS_PER_FILE) {
        return failure(filePath, 'too-large');
      }
      index = result.nextIndex;
      continue;
    }
    if (
      line.startsWith(CONFLICT_BASE_MARKER) ||
      line.startsWith(CONFLICT_MID_MARKER) ||
      line.startsWith(CONFLICT_END_MARKER)
    ) {
      return failure(filePath, 'orphan-marker', index + 1);
    }
    index += 1;
  }
  if (hunks.length === 0) return failure(filePath, 'no-conflicts');
  return { ok: true, file: { filePath, hunks } };
}

/**
 * Replaces every hunk's marker lines with its proposed resolution.
 *
 * Applied from the last hunk to the first so an earlier hunk's line numbers,
 * computed against the original text, stay valid as later splices change the
 * line count. A hunk with no entry in `proposals` is left untouched — the
 * caller decides whether that makes the whole file unsafe to apply; this
 * function only ever resolves what it was given.
 */
export function applyConflictResolutions(
  content: string,
  hunks: readonly ConflictHunk[],
  proposals: ReadonlyMap<string, ConflictProposal>,
): string {
  const lines = content.split('\n');
  const orderedByStartLine = [...hunks].sort((a, b) => b.startLine - a.startLine);
  for (const hunk of orderedByStartLine) {
    const proposal = proposals.get(hunk.id);
    if (proposal === undefined) continue;
    const replacement = proposal.resolvedText.length === 0 ? [] : proposal.resolvedText.split('\n');
    lines.splice(hunk.startLine - 1, hunk.endLine - hunk.startLine + 1, ...replacement);
  }
  return lines.join('\n');
}
