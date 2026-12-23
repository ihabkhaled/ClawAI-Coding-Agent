/** What a workspace search asks of a file: which files can match, and the lines that do. */
import { findMultilineMatches } from '../core/workspace-search-query';

import type { SearchHit } from './vscode-filesystem-tool-executor.types';

/**
 * The default pattern narrowed to the wanted file types, so the candidate cap is
 * spent on files that can match. Unnarrowed, a search for TypeScript opened 303
 * files out of 5,000 candidates and missed a class that was there.
 */
export function patternForTypes(pattern: string, extensions: ReadonlySet<string>): string {
  return pattern === '**/*' && extensions.size > 0
    ? `**/*.{${[...extensions].sort((left, right) => left.localeCompare(right)).join(',')}}`
    : pattern;
}

const MAX_SEARCH_LINE_CHARS = 2_000;

/**
 * The lines either side of a match.
 *
 * Surrounding lines are what turn "this file mentions the symbol" into "this
 * is the definition", and reading them here saves the separate file read the
 * model otherwise makes for every hit worth judging.
 */
function contextAround(
  lines: readonly string[],
  index: number,
  radius: number,
): { before: string[]; after: string[] } {
  const bounded = (line: string): string => line.slice(0, 500);
  return {
    before: lines.slice(Math.max(0, index - radius), index).map(bounded),
    after: lines.slice(index + 1, index + 1 + radius).map(bounded),
  };
}

function lineMatches(
  text: string,
  matcher: RegExp,
  path: string,
  contextLines: number,
): SearchHit[] {
  const lines = text.split(/\r?\n/u);
  const hits: SearchHit[] = [];
  for (const [index, line] of lines.entries()) {
    // A caller-supplied regex runs against a bounded prefix. An unbounded line
    // is the input that turns a nested quantifier into a hang, and no useful
    // match is lost: the preview never showed more than this either.
    if (matcher.test(line.slice(0, MAX_SEARCH_LINE_CHARS))) {
      hits.push({
        path,
        line: index + 1,
        preview: line.slice(0, 500),
        ...(contextLines === 0 ? {} : { context: contextAround(lines, index, contextLines) }),
      });
    }
  }
  return hits;
}

/**
 * Every place one file matched, in the shape the result list uses.
 *
 * A multiline pattern is a different question, not a different flag: it asks
 * where a span is, so it runs over the text and reports the line the span
 * starts on. Context lines are a per-line idea and are left out of it, because
 * the match already carries its own span.
 */
export function fileMatches(
  text: string,
  matcher: RegExp,
  path: string,
  multiline: boolean,
  contextLines: number,
): SearchHit[] {
  if (!multiline) {
    return lineMatches(text, matcher, path, contextLines);
  }
  return findMultilineMatches(text, matcher).map((match) => ({
    path,
    line: match.line,
    preview: match.preview,
  }));
}
