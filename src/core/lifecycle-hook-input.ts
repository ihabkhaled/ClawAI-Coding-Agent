import { redactText } from './redaction';

import type { HookPayload } from './lifecycle-hook-events.types';

/** The longest text value a hook is given; names are short, so more is noise. */
export const HOOK_INPUT_TEXT_LIMIT = 500;

/** Redacted before it is cut, so a cut can never leave half a secret unrecognised. */
function boundedText(value: string): string {
  return redactText(value).slice(0, HOOK_INPUT_TEXT_LIMIT);
}

/**
 * The one line of JSON a hook reads on its standard input.
 *
 * Names and ids in it can come from a model or a repository, so every text
 * value is redacted and bounded. It travels as input rather than as arguments
 * or environment variables, where such text could change what the command does.
 */
export function lifecycleHookInput(payload: HookPayload): string {
  const fields: [string, unknown][] = Object.entries(payload);
  const bounded = fields.map(([key, value]): [string, unknown] => [
    key,
    typeof value === 'string' ? boundedText(value) : value,
  ]);
  return `${JSON.stringify({ schemaVersion: 1, ...Object.fromEntries(bounded) })}\n`;
}
