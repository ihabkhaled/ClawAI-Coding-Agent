import { z } from 'zod';

import { DATA_BLOCK_RULE, dataBlock } from './code-excerpt';
import {
  CODE_MAP_FALLBACK_FILES,
  CODE_MAP_MAX_ANSWER_CHARACTERS,
  CODE_MAP_MAX_ARROWS,
  CODE_MAP_MAX_FILES,
  CODE_MAP_MAX_STEPS,
  CODE_MAP_MAX_WORDS,
  CODE_MAP_NEAR_LINES,
} from './code-map.constants';
import { jsonObjectIn, modelLineSchema, requiredModelLineSchema } from './model-json';
import { scrubTeamText } from './model-team-brief';
import { normalizeWorkspacePath } from './workspace-path-policy';

import type {
  CodeMap,
  CodeMapStep,
  DraftArrow,
  DraftCodeMap,
  DraftStep,
  FileChoice,
} from './code-map.types';

const SOURCE_FILE =
  /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|php|swift|scala|vue|svelte|c|cc|cpp|h|hpp|m|dart|ex|exs|sql|prisma|graphql|proto)$/iu;
const TEST_FILE = /(?:^|[/._-])(?:tests?|specs?|__tests__|fixtures|mocks?)(?:[/._-]|$)/iu;

/** The question's own words, for ranking and searching. */
export function questionWords(question: string): readonly string[] {
  const words = question.toLowerCase().match(/[\p{L}\p{N}_]{4,}/gu) ?? [];
  return [...new Set(words)].slice(0, CODE_MAP_MAX_WORDS);
}

function pathScore(path: string, words: readonly string[]): number {
  const lower = path.toLowerCase();
  const named = words.filter((word) => lower.includes(word)).length;
  return named * 4 + (SOURCE_FILE.test(path) ? 3 : 0) - (TEST_FILE.test(path) ? 2 : 0);
}

/** Likely files first, so a list cut at its limit keeps them. */
export function rankPaths(paths: readonly string[], words: readonly string[]): readonly string[] {
  return paths
    .map((path) => ({ path, score: pathScore(path, words), depth: path.split('/').length }))
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.depth - right.depth ||
        left.path.localeCompare(right.path, 'en'),
    )
    .map(({ path }) => path);
}

export function fileChoicePrompt(question: string, paths: readonly string[]): string {
  return [
    'Choose the source files that together answer a question about a code base.',
    DATA_BLOCK_RULE,
    dataBlock('question', scrubTeamText(question)),
    dataBlock('files', paths.join('\n')),
    `Answer with one JSON object and nothing else: {"files": ["path from the list"], "words": ["identifier or word to search for in them"]}. At most ${String(CODE_MAP_MAX_FILES)} files and ${String(CODE_MAP_MAX_WORDS)} words. Copy each path exactly.`,
  ].join('\n\n');
}

const choiceSchema = z
  .object({
    files: z.array(z.string().max(1_024)).max(200),
    words: z.array(z.string().max(200)).max(200).default([]),
  })
  .strict();

/** Only files that were offered count; with none, the best ranked ones are read. */
export function parseFileChoice(
  answer: string,
  offered: readonly string[],
  ownWords: readonly string[],
): FileChoice {
  const known = new Set(offered);
  const parsed = choiceSchema.safeParse(jsonObjectIn(answer, CODE_MAP_MAX_ANSWER_CHARACTERS));
  const chosen = parsed.success
    ? [...new Set(parsed.data.files.map(normalizeWorkspacePath))].filter((path) => known.has(path))
    : [];
  const words = parsed.success ? parsed.data.words.map((word) => word.trim()) : [];
  return {
    files:
      chosen.length > 0
        ? chosen.slice(0, CODE_MAP_MAX_FILES)
        : offered.slice(0, CODE_MAP_FALLBACK_FILES),
    words: [...new Set([...words, ...ownWords])]
      .filter((word) => word.length >= 3)
      .slice(0, CODE_MAP_MAX_WORDS),
  };
}

export function codeMapPrompt(input: {
  readonly question: string;
  readonly language: string;
  readonly files: readonly { readonly path: string; readonly excerpt: string }[];
}): string {
  return [
    'Draw a map of how this code answers a question, as steps in the order they happen.',
    `${DATA_BLOCK_RULE} Each code line starts with its number and "|".`,
    dataBlock('question', scrubTeamText(input.question)),
    ...input.files.map(({ path, excerpt }) => dataBlock('file', `path: ${path}\n${excerpt}`)),
    [
      'Answer with one JSON object and nothing else:',
      '{"title": "short title", "steps": [{"id": "a", "title": "what happens", "detail": "one or two sentences", "path": "path of the file", "line": 12, "code": "the text of that line"}], "arrows": [{"from": "a", "to": "b", "label": "optional, a few words"}]}',
      `At most ${String(CODE_MAP_MAX_STEPS)} steps and ${String(CODE_MAP_MAX_ARROWS)} arrows.`,
      'Every step names one line shown above, and "code" is copied exactly from that line without its number. Steps with a wrong place are thrown away. Leave out what the code above does not show.',
      `Write titles, details and labels in the language with the code "${input.language}".`,
    ].join('\n'),
  ].join('\n\n');
}

const idSchema = z.string().min(1).max(40);
const stepSchema = z
  .object({
    id: idSchema,
    title: requiredModelLineSchema(120),
    detail: modelLineSchema(500).optional(),
    path: z.string().min(1).max(1_024).transform(normalizeWorkspacePath),
    line: z.number().int().min(1).max(10_000_000),
    code: z.string().min(1).max(2_000),
  })
  .strict();
const arrowSchema = z
  .object({ from: idSchema, to: idSchema, label: modelLineSchema(60).optional() })
  .strict();
const mapSchema = z
  .object({
    title: requiredModelLineSchema(120),
    steps: z.array(z.unknown()).min(1).max(200),
    arrows: z.array(z.unknown()).max(400).default([]),
  })
  .strict();

function draftSteps(candidates: readonly unknown[]): readonly DraftStep[] {
  const ids = new Set<string>();
  const steps: DraftStep[] = [];
  for (const candidate of candidates) {
    const parsed = stepSchema.safeParse(candidate);
    if (!parsed.success || ids.has(parsed.data.id) || steps.length >= CODE_MAP_MAX_STEPS) continue;
    ids.add(parsed.data.id);
    steps.push({ ...parsed.data, detail: parsed.data.detail ?? '' });
  }
  return steps;
}

/** Nothing when the answer is not a map at all; a single bad step is left out and counted. */
export function parseCodeMap(answer: string): DraftCodeMap | undefined {
  const parsed = mapSchema.safeParse(jsonObjectIn(answer, CODE_MAP_MAX_ANSWER_CHARACTERS));
  if (!parsed.success) return undefined;
  const steps = draftSteps(parsed.data.steps);
  const arrows = parsed.data.arrows.flatMap((candidate): DraftArrow[] => {
    const arrow = arrowSchema.safeParse(candidate);
    return arrow.success ? [{ ...arrow.data, label: arrow.data.label ?? '' }] : [];
  });
  return {
    title: parsed.data.title,
    steps,
    arrows: arrows.slice(0, CODE_MAP_MAX_ARROWS),
    malformed: parsed.data.steps.length - steps.length,
  };
}

function squeezed(text: string): string {
  return text.replaceAll(/\s+/gu, ' ').trim();
}

/**
 * The line (1-based) that really holds the quoted code, or nothing.
 *
 * Models miscount lines more often than they misquote them, so a quote found a few lines away, or
 * in exactly one other place, corrects the number.
 */
export function anchoredLine(
  lines: readonly string[],
  line: number,
  code: string,
): number | undefined {
  const quoted = code.split(/\r?\n/u).find((part) => part.trim() !== '') ?? '';
  const wanted = squeezed(quoted.replace(/^\s*\d+\| ?/u, ''));
  // A lone bracket is on many lines and proves nothing.
  if (wanted.replaceAll(/[^\p{L}\p{N}]/gu, '').length < 3) return undefined;
  const found = lines.flatMap((text, index) =>
    squeezed(text).includes(wanted) ? [index + 1] : [],
  );
  const [nearest] = found.sort((left, right) => Math.abs(left - line) - Math.abs(right - line));
  if (nearest === undefined) return undefined;
  const certain = found.length === 1 || Math.abs(nearest - line) <= CODE_MAP_NEAR_LINES;
  return certain ? nearest : undefined;
}

/** Keeps the steps whose place is real; an arrow survives only with both of its ends. */
export async function checkCodeMap(
  draft: DraftCodeMap,
  linesOf: (path: string) => Promise<readonly string[] | undefined>,
): Promise<CodeMap> {
  const steps: CodeMapStep[] = [];
  const positions = new Map<string, number>();
  for (const { id, title, detail, path, line, code } of draft.steps) {
    const lines = await linesOf(path);
    const at = lines === undefined ? undefined : anchoredLine(lines, line, code);
    if (at === undefined) continue;
    positions.set(id, steps.length);
    steps.push({ title, detail, path, line: at });
  }
  return {
    title: draft.title,
    steps,
    arrows: draft.arrows.flatMap(({ from, to, label }) => {
      const start = positions.get(from);
      const end = positions.get(to);
      return start === undefined || end === undefined ? [] : [{ from: start, to: end, label }];
    }),
    dropped: draft.malformed + draft.steps.length - steps.length,
  };
}
