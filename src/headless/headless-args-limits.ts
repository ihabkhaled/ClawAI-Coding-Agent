import { toolLimitProblem, resolveToolLimits } from '../core/tool-limits';
import { TOOL_LIMIT_KEYS } from '../core/tool-limits.constants';
import { FILE_WALK_BUDGET_MS } from '../sdk/file-tools.constants';

import type { ToolLimitKey } from '../core/tool-limits.types';
import type { HeadlessInvocation } from './headless-args.types';

type LimitFlags = Pick<HeadlessInvocation, 'toolLimits'>;

/** The text of a `--limit` value as a number; anything else stays text so the table names the problem. */
function limitNumber(text: string): number | string {
  return /^[+-]?\d+(?:\.\d+)?$/u.test(text) ? Number(text) : text;
}

/** Editor-only keys: the command line has no such cap, so naming one would change nothing. */
const EDITOR_ONLY_KEYS: readonly string[] = ['searchMaxFiles', 'searchMaxMegabytes'];

function isLimitKey(key: string): key is ToolLimitKey {
  return TOOL_LIMIT_KEYS.some((candidate) => candidate === key);
}

/** One `key=number` entry: the limit it sets, or the message naming what is wrong. */
function oneLimit(entry: string): readonly [ToolLimitKey, number] | string {
  const at = entry.indexOf('=');
  const key = at === -1 ? entry : entry.slice(0, at);
  if (at === -1 || at === entry.length - 1) {
    return `--limit needs key=number, for example searchMaxMatches=200 (got "${entry}").`;
  }
  if (EDITOR_ONLY_KEYS.includes(key)) {
    return `--limit: ${key} is an editor setting; the command line has no such cap.`;
  }
  if (!isLimitKey(key)) {
    return `--limit: "${key}" is not a limit. Use one of ${TOOL_LIMIT_KEYS.join(', ')}.`;
  }
  const value = limitNumber(entry.slice(at + 1));
  const problem = toolLimitProblem(key, value);
  if (problem !== undefined || typeof value !== 'number') {
    return `--limit: ${problem ?? `${key} must be a whole number.`}`;
  }
  return [key, value];
}

/**
 * `--limit key=number`, repeatable, the last one for a key wins. With none, nothing is
 * set and the SDK keeps its own numbers. With any, the rest are the table's defaults,
 * except the search walk: the command line keeps its 8 seconds (the editor's is 20).
 */
export function checkedLimits(values: ReadonlyMap<string, readonly string[]>): LimitFlags | string {
  const entries = values.get('limit');
  if (entries === undefined) return {};
  const chosen: Partial<Record<ToolLimitKey, number>> = {
    searchTimeoutSeconds: FILE_WALK_BUDGET_MS / 1_000,
  };
  for (const entry of entries) {
    const parsed = oneLimit(entry);
    if (typeof parsed === 'string') return parsed;
    chosen[parsed[0]] = parsed[1];
  }
  return { toolLimits: resolveToolLimits(chosen) };
}
