import { cleanGitHubText } from './pull-request-text';
import { hasUnterminatedPrivateKey } from './redaction-linear';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type {
  OpenDiffHunk,
  PullRequestDiff,
  PullRequestDiffFile,
  PullRequestDiffLine,
  RenderedPullRequestDiff,
} from './pull-request-diff.types';

const HUNK_HEADER = /^@@ -\d{1,9}(?:,(\d{1,9}))? \+(\d{1,9})(?:,(\d{1,9}))? @@/u;
const NEW_FILE_PREFIX = '+++ b/';

/** How much of one very long line a reviewer is shown. */
const SHOWN_LINE_CHARS = 500;

function openHunk(header: string): OpenDiffHunk | undefined {
  const match = HUNK_HEADER.exec(header);
  if (match === null) return undefined;
  return {
    nextLine: Number(match[2]),
    oldLeft: Number(match[1] ?? '1'),
    newLeft: Number(match[3] ?? '1'),
    lines: [],
  };
}

function isComplete(hunk: OpenDiffHunk): boolean {
  return hunk.oldLeft === 0 && hunk.newLeft === 0;
}

/** Adds one line to the hunk; false when the line does not fit what the header promised. */
function consume(hunk: OpenDiffHunk, raw: string): boolean {
  const marker = raw.charAt(0);
  const text = raw.slice(1);
  if (marker === '\\') return true;
  if (marker === '-') {
    hunk.oldLeft -= 1;
    hunk.lines.push({ kind: 'removed', line: undefined, text });
    return hunk.oldLeft >= 0;
  }
  if (marker !== '+' && marker !== ' ' && marker !== '') return false;
  const added = marker === '+';
  hunk.newLeft -= 1;
  if (!added) hunk.oldLeft -= 1;
  hunk.lines.push({ kind: added ? 'added' : 'context', line: hunk.nextLine, text });
  hunk.nextLine += 1;
  return hunk.newLeft >= 0 && hunk.oldLeft >= 0;
}

/**
 * Reads a unified diff into files and numbered lines.
 *
 * Lines are counted against each hunk's header, never recognised by how they
 * look: a pull request can add a line that reads `+++ b/other.ts`, and it must
 * not move the lines after it to another file. A hunk that does not add up is
 * dropped with the rest of its file, because its numbers would be guesses.
 */
export function parsePullRequestDiff(diff: string): PullRequestDiff {
  const files: { path: string; hunks: PullRequestDiffLine[][] }[] = [];
  let current: { path: string; hunks: PullRequestDiffLine[][] } | undefined;
  let hunk: OpenDiffHunk | undefined;
  let unreadable = 0;

  const header = (line: string): void => {
    if (line.startsWith('diff --git ')) {
      current = undefined;
    } else if (line.startsWith(NEW_FILE_PREFIX)) {
      const path = line.slice(NEW_FILE_PREFIX.length).replace(/\t$/u, '');
      current = { path: normalizeWorkspacePath(path), hunks: [] };
      files.push(current);
    } else if (line.startsWith('+++ "')) {
      // A name git had to quote. Its lines are not shown, so nothing can be said about them.
      unreadable += 1;
    } else if (current !== undefined) {
      hunk = openHunk(line);
    }
  };

  for (const raw of diff.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (hunk === undefined) {
      header(line);
    } else if (!consume(hunk, line)) {
      unreadable += 1;
      hunk = undefined;
      current = undefined;
      header(line);
    }
    if (hunk !== undefined && isComplete(hunk)) {
      current?.hunks.push(hunk.lines);
      hunk = undefined;
    }
  }
  return { files, unreadable: hunk === undefined ? unreadable : unreadable + 1 };
}

function shownText(line: PullRequestDiffLine): string {
  return cleanGitHubText(line.text).slice(0, SHOWN_LINE_CHARS);
}

function renderHunk(hunk: readonly PullRequestDiffLine[]): {
  text: string;
  shown: [number, string][];
} {
  const shown: [number, string][] = [];
  const rows = hunk.map((line) => {
    const text = shownText(line);
    if (line.line === undefined) return `      - ${text}`;
    shown.push([line.line, text]);
    return `${String(line.line).padStart(6)}${line.kind === 'added' ? '+' : ' '} ${text}`;
  });
  return { text: rows.join('\n'), shown };
}

/** Adds the hunks of one file that still fit; false when any of it was left out. */
function renderFile(
  file: PullRequestDiffFile,
  budget: { left: number },
  output: { text: string[]; lines: Map<string, Map<number, string>> },
): boolean {
  const heading = `File: ${file.path}`;
  const lines = new Map<number, string>();
  const parts: string[] = [];
  let whole = true;
  for (const hunk of file.hunks) {
    const rendered = renderHunk(hunk);
    const cost = rendered.text.length + (parts.length === 0 ? heading.length + 2 : 5);
    if (cost > budget.left) {
      whole = false;
      break;
    }
    budget.left -= cost;
    parts.push(rendered.text);
    for (const [line, text] of rendered.shown) lines.set(line, text);
  }
  if (parts.length > 0) {
    output.text.push(`${heading}\n${parts.join('\n ...\n')}`);
    output.lines.set(file.path, lines);
  }
  return whole;
}

/**
 * True when a hunk holds the start or body of a private key. Redaction works one
 * line at a time and the key rule needs the BEGIN line and the body together,
 * so the whole hunk is judged and the file is withheld, as the model team does.
 */
function holdsKeyMaterial(file: PullRequestDiffFile): boolean {
  return file.hunks.some((hunk) => {
    const joined = hunk.map((line) => line.text).join('\n');
    return joined.includes('PRIVATE KEY-----') || hasUnterminatedPrivateKey(joined);
  });
}

/**
 * The diff with the new file's line numbers written out, inside a budget.
 *
 * Whole hunks only, and the lines that were shown are handed back with it: a
 * finding about anything else is a finding about something nobody read.
 */
export function renderPullRequestDiff(
  diff: PullRequestDiff,
  maxChars: number,
  isExcluded: (path: string) => boolean = () => false,
): RenderedPullRequestDiff {
  const budget = { left: maxChars };
  const output = { text: [] as string[], lines: new Map<string, Map<number, string>>() };
  const omitted: string[] = [];
  for (const file of diff.files) {
    // A file the user keeps private, or that holds a key, is counted as left out and never shown.
    const safe =
      isSafeRelativeWorkspacePath(file.path) && !isExcluded(file.path) && !holdsKeyMaterial(file);
    if (!safe || !renderFile(file, budget, output)) omitted.push(file.path);
  }
  return { text: output.text.join('\n\n'), lines: output.lines, omitted };
}
