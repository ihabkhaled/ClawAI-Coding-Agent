import {
  ACCOUNT_WIDE_CODES,
  GENERIC_PLAN_LIMIT_PATTERN,
  LIMIT_REASON_BY_CODE,
  LIMIT_REFUSAL_PROFILES,
  RUNTIME_QUOTA_CODE,
} from './limit-refusal.constants';

import type { LimitReason, LimitRefusal } from './limit-refusal.types';

function reasonFor(code: string): LimitReason | undefined {
  if (Object.hasOwn(LIMIT_REASON_BY_CODE, code)) return LIMIT_REASON_BY_CODE[code];
  if (code === RUNTIME_QUOTA_CODE) return 'plan-limit';
  return GENERIC_PLAN_LIMIT_PATTERN.test(code) ? 'plan-limit' : undefined;
}

/**
 * What a platform code says about the account: which allowance ran out, whether
 * another model could still answer, and what buying would clear it. `undefined`
 * for every code that is not a quota, plan or credit refusal.
 */
export function limitRefusal(code: string | undefined): LimitRefusal | undefined {
  if (code === undefined) return undefined;
  const reason = reasonFor(code);
  if (reason === undefined) return undefined;
  const profile = LIMIT_REFUSAL_PROFILES[reason];
  return {
    ...profile,
    code,
    reason,
    accountWide: profile.accountWide || ACCOUNT_WIDE_CODES.includes(code),
  };
}

/** The English sentence for a limit code; the code itself when it is not one. */
export function describeLimitRefusal(code: string): string {
  return limitRefusal(code)?.sentence.replace('{code}', code) ?? code;
}

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/**
 * The limit code an error carries, from whichever client raised it: the editor's
 * backend client (`refusalCode`), the chat stream (`metadata.code`) or the
 * headless client (`code`). Only the structured field counts, never the message.
 */
export function refusalCodeOf(error: unknown): string | undefined {
  const candidates = [
    field(error, 'refusalCode'),
    field(field(error, 'metadata'), 'code'),
    field(error, 'code'),
  ];
  return candidates.find(
    (candidate): candidate is string =>
      typeof candidate === 'string' && limitRefusal(candidate) !== undefined,
  );
}
