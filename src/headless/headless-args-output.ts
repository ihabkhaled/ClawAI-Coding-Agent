import path from 'node:path';

import { SPEND_MAX_USD } from './spend-guard.constants';

import type { HeadlessInvocation } from './headless-args.types';

type Values = ReadonlyMap<string, readonly string[]>;
type OutputFlags = Partial<
  Pick<
    HeadlessInvocation,
    'quiet' | 'stdin' | 'outputSchemaFile' | 'answerFile' | 'maxSpendMicroUsd'
  >
>;

const DOLLARS = /^\d{1,6}(?:\.\d{1,4})?$/u;

function spendFlag(raw: string | undefined): OutputFlags | string {
  if (raw === undefined) return {};
  const dollars = DOLLARS.test(raw) ? Number(raw) : 0;
  return dollars > 0 && dollars <= SPEND_MAX_USD
    ? { maxSpendMicroUsd: Math.round(dollars * 1_000_000) }
    : `--max-spend must be an amount in US dollars above 0 and up to ${String(SPEND_MAX_USD)}, such as 2.50.`;
}

function stdinFlag(flags: ReadonlySet<string>): OutputFlags {
  if (flags.has('--stdin')) return { stdin: 'wait' };
  return flags.has('--no-stdin') ? { stdin: 'ignore' } : {};
}

/**
 * `--stdin`, `--no-stdin`, `--output-schema`, `--answer-file`, `--quiet` and
 * `--max-spend`, validated. Only flags that were given appear in the result; a
 * string is the first mistake found.
 */
export function outputFlags(
  values: Values,
  flags: ReadonlySet<string>,
  cwd: string,
): OutputFlags | string {
  if (flags.has('--stdin') && flags.has('--no-stdin')) {
    return '--stdin and --no-stdin cannot be combined.';
  }
  const spend = spendFlag(values.get('maxSpend')?.at(-1));
  if (typeof spend === 'string') return spend;
  const schema = values.get('outputSchema')?.at(-1);
  const answer = values.get('answerFile')?.at(-1);
  return {
    ...spend,
    ...stdinFlag(flags),
    ...(flags.has('--quiet') || flags.has('-q') ? { quiet: true as const } : {}),
    ...(schema === undefined ? {} : { outputSchemaFile: path.resolve(cwd, schema) }),
    ...(answer === undefined ? {} : { answerFile: path.resolve(cwd, answer) }),
  };
}
