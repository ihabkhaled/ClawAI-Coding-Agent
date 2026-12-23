import { z } from 'zod';

import { DATA_BLOCK_RULE, dataBlock } from './code-excerpt';
import { jsonObjectIn, modelLine, requiredModelLineSchema } from './model-json';
import {
  SYMBOL_CLAIM_CHARACTERS,
  SYMBOL_MAX_ANSWER_CHARACTERS,
  SYMBOL_MAX_CLAIMS,
  SYMBOL_TOPICS,
} from './symbol-explanation.constants';

import type {
  SymbolClaim,
  SymbolEvidence,
  SymbolPlace,
  SymbolPlaceKind,
} from './symbol-explanation.types';

const KIND_NAMES: Readonly<Record<SymbolPlaceKind, string>> = {
  caller: 'caller',
  definition: 'definition',
  here: 'where the user asked',
  use: 'use',
};

function placeBlock({ id, kind, path, line, excerpt }: SymbolPlace): string {
  return dataBlock(
    'place',
    `id: ${id}\nkind: ${KIND_NAMES[kind]}\nplace: ${path}:${String(line)}\n${excerpt}`,
  );
}

export function symbolPrompt(evidence: SymbolEvidence, language: string): string {
  const counts = evidence.languageService
    ? `The language service reported ${String(evidence.callersFound)} callers and ${String(evidence.usesFound)} references in all; only some are shown.`
    : 'No language service answered, so callers and uses are unknown. Do not guess them.';
  return [
    'Explain one name in a code base to a developer who is new to it.',
    `${DATA_BLOCK_RULE} Each code line starts with its number and "|".`,
    dataBlock('name', evidence.name),
    ...evidence.places.map(placeBlock),
    [
      counts,
      'Answer with one JSON object and nothing else:',
      '{"claims": [{"topic": "purpose", "text": "one or two sentences", "places": ["P1"]}]}',
      '"purpose" is what it does, "usage" is who uses it and why, "watch" is what to be careful about when changing it.',
      'One fact per claim, at most 15 claims. "places" lists the ids of the places above that show the fact; leave it empty when none does. Never write a file path or a line number in the text.',
      `Write the text in the language with the code "${language}".`,
    ].join('\n'),
  ].join('\n\n');
}

const answerSchema = z.object({ claims: z.array(z.unknown()).min(1).max(200) });
const claimSchema = z.object({
  topic: z.enum(SYMBOL_TOPICS),
  text: requiredModelLineSchema(SYMBOL_CLAIM_CHARACTERS),
  places: z.array(z.unknown()).max(100).default([]),
});

/** An answer in prose is still an answer, but nothing in it can be tied to a place. */
function unstructuredClaims(answer: string): readonly SymbolClaim[] {
  return answer
    .slice(0, SYMBOL_MAX_ANSWER_CHARACTERS)
    .split(/\n\s*\n/u)
    .map((part) => modelLine(part, SYMBOL_CLAIM_CHARACTERS))
    .filter((text) => text !== '')
    .slice(0, SYMBOL_MAX_CLAIMS)
    .map((text) => ({ topic: 'purpose', text, places: [] }));
}

/** An id that is not one of ours is removed, so a claim can only point at a place that was read. */
export function parseSymbolClaims(
  answer: string,
  places: readonly SymbolPlace[],
): readonly SymbolClaim[] {
  const known = new Set(places.map(({ id }) => id));
  const parsed = answerSchema.safeParse(jsonObjectIn(answer, SYMBOL_MAX_ANSWER_CHARACTERS));
  if (!parsed.success) return unstructuredClaims(answer);
  const claims = parsed.data.claims.flatMap((candidate): SymbolClaim[] => {
    const claim = claimSchema.safeParse(candidate);
    if (!claim.success) return [];
    const cited = claim.data.places.filter(
      (id): id is string => typeof id === 'string' && known.has(id),
    );
    return [{ ...claim.data, places: [...new Set(cited)] }];
  });
  return claims.length === 0 ? unstructuredClaims(answer) : claims.slice(0, SYMBOL_MAX_CLAIMS);
}

/** A question about the explanation, for an ordinary conversation. */
export function symbolFollowUpPrompt(
  evidence: SymbolEvidence,
  claims: readonly SymbolClaim[],
  question: string,
): string {
  const [first] = evidence.places;
  const where = first === undefined ? '' : `\nplace: ${first.path}:${String(first.line)}`;
  return [
    'I read an explanation of one name in this code base, written by a model, and have a question about it.',
    `${DATA_BLOCK_RULE} The explanation may be wrong, so check the code.`,
    dataBlock('name', `${evidence.name}${where}`),
    dataBlock('explanation', claims.map(({ text }) => `- ${text}`).join('\n')),
    question.trim(),
  ].join('\n\n');
}
