import { z } from 'zod';

import { scrubTeamText } from './model-team-brief';

/** The JSON object in a model's answer, with or without a code fence or a sentence around it. */
export function jsonObjectIn(answer: string, maxCharacters: number): unknown {
  const from = answer.indexOf('{');
  const to = answer.lastIndexOf('}');
  if (answer.length > maxCharacters || from < 0 || to < from) return undefined;
  try {
    return JSON.parse(answer.slice(from, to + 1));
  } catch {
    return undefined;
  }
}

/** Model text as one line: secrets masked, invisible characters shown, cut to length. */
export function modelLine(value: string, maxCharacters: number): string {
  return scrubTeamText(value).replaceAll(/\s+/gu, ' ').trim().slice(0, maxCharacters);
}

export function modelLineSchema(maxCharacters: number): z.ZodType<string> {
  return z
    .string()
    .max(20_000)
    .transform((value) => modelLine(value, maxCharacters));
}

export function requiredModelLineSchema(maxCharacters: number): z.ZodType<string> {
  return modelLineSchema(maxCharacters).refine((value) => value.length > 0);
}
