import { headlessExitCode } from '../core/headless-outcome';

import { outputSchemaProblems } from './output-schema';
import {
  OUTPUT_JSON_MAX_STARTS,
  OUTPUT_SCHEMA_ERROR_CODE,
  OUTPUT_SCHEMA_RETRIES,
} from './output-schema.constants';

import type { AgentResult } from '../sdk/create-agent.types';
import type { HeadlessResult } from './headless-result.types';
import type { OutputSchema } from './output-schema.types';

type Found = { readonly value: unknown } | undefined;

function parsed(text: string): Found {
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return undefined;
  }
}

/** The last code block that holds JSON. Its opening mark may follow text on the same line. */
function lastBlock(text: string): Found {
  const lines = text.split('\n');
  const end = lines.map((line) => line.trim()).lastIndexOf('```');
  const from = Math.max(0, end - OUTPUT_JSON_MAX_STARTS);
  for (let start = end - 1; start >= from; start -= 1) {
    if (lines[start]?.includes('```') !== true) continue;
    const found = parsed(lines.slice(start + 1, end).join('\n'));
    if (found !== undefined) return found;
  }
  return undefined;
}

/** JSON that starts after some prose and runs to the end of the text. */
function trailingJson(text: string): Found {
  let tries = 0;
  for (const match of text.matchAll(/[{[]/gu)) {
    tries += 1;
    if (tries > OUTPUT_JSON_MAX_STARTS) return undefined;
    const found = parsed(text.slice(match.index));
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * The JSON answer in a run's text. A run streams every turn into one text, so
 * the answer usually has the model's remarks in front of it.
 */
export function jsonAnswer(text: string): Found {
  return parsed(text) ?? lastBlock(text) ?? trailingJson(text);
}

/** The task, followed by the shape its answer must have. */
export function promptWithOutputSchema(prompt: string, schema: OutputSchema): string {
  return [
    prompt,
    '',
    'When the task is done, finish with one JSON value that matches the JSON Schema below, alone in a ```json code block, and write nothing after it.',
    JSON.stringify(schema.root),
  ].join('\n');
}

function correctionPrompt(problems: readonly string[], schema: OutputSchema): string {
  return promptWithOutputSchema(
    `Your last answer did not match the required JSON Schema:\n${problems.map((problem) => `- ${problem}`).join('\n')}\nDo not repeat the work. Only give the same answer again in the right shape.`,
    schema,
  );
}

type Checked =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly problems: readonly string[] };

function checkAnswer(text: string, schema: OutputSchema): Checked {
  const found = jsonAnswer(text);
  if (found === undefined) return { ok: false, problems: ['the answer has no JSON in it'] };
  const problems = outputSchemaProblems(schema, found.value);
  return problems.length === 0 ? { ok: true, value: found.value } : { ok: false, problems };
}

function added(total: AgentResult, last: AgentResult): AgentResult {
  return {
    ...last,
    toolCalls: total.toolCalls + last.toolCalls,
    deniedCalls: total.deniedCalls + last.deniedCalls,
    text: total.text + last.text,
  };
}

/**
 * Checks a finished run's answer against the schema and asks again, on the same
 * thread, when it does not match. `ask` returns undefined when the run's limits
 * leave no room for another question. A run that ended any other way is left alone.
 */
export async function withStructuredOutput(
  first: AgentResult,
  schema: OutputSchema,
  ask: (
    prompt: string,
    used: { readonly attempt: number; readonly toolCalls: number },
  ) => Promise<AgentResult | undefined>,
): Promise<HeadlessResult> {
  let total = first;
  let answer = first.text;
  for (let attempt = 1; ; attempt += 1) {
    if (total.outcome !== 'completed') return total;
    const checked = checkAnswer(answer, schema);
    if (checked.ok) return { ...total, structuredOutput: checked.value };
    const next =
      attempt > OUTPUT_SCHEMA_RETRIES
        ? undefined
        : await ask(correctionPrompt(checked.problems, schema), {
            attempt,
            toolCalls: total.toolCalls,
          });
    if (next === undefined) {
      return {
        ...total,
        outcome: 'failed',
        exitCode: headlessExitCode('failed'),
        errorCode: OUTPUT_SCHEMA_ERROR_CODE,
        error: `${OUTPUT_SCHEMA_ERROR_CODE}: ${checked.problems.join('; ')}`,
      };
    }
    answer = next.text;
    total = added(total, next);
  }
}
