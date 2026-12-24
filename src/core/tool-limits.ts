import { TOOL_LIMIT_TABLE } from './tool-limits.constants';

import type {
  ToolLimitDefinition,
  ToolLimitKey,
  ToolLimitRaw,
  ToolLimitValues,
} from './tool-limits.types';

const BYTES_PER_KILOBYTE = 1_024;
const BYTES_PER_MEGABYTE = 1_024 * 1_024;
const MS_PER_SECOND = 1_000;

function definitionOf(key: ToolLimitKey): ToolLimitDefinition {
  const found = TOOL_LIMIT_TABLE.find((entry) => entry.key === key);
  if (found === undefined) {
    throw new Error(`Unknown limit: ${key}`);
  }
  return found;
}

function acceptable(entry: ToolLimitDefinition, value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= entry.min && value <= entry.max
  );
}

/** A plain-English problem with a value, or undefined when it is fine. */
export function toolLimitProblem(key: ToolLimitKey, value: unknown): string | undefined {
  const entry = TOOL_LIMIT_TABLE.find((candidate) => candidate.key === key);
  if (entry === undefined) {
    return `"${key}" is not a limit that can be changed.`;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return `${key} must be a whole number of ${entry.unit}.`;
  }
  if (!acceptable(entry, value)) {
    return `${key} must be between ${String(entry.min)} and ${String(entry.max)} ${entry.unit}.`;
  }
  return undefined;
}

function pick(source: Record<string, unknown>, key: ToolLimitKey): number {
  const entry = definitionOf(key);
  const value = source[key];
  return acceptable(entry, value) ? value : entry.default;
}

/** Full limits from a partial record. A missing or bad value is the default, never an edge, never an error. */
export function resolveToolLimits(raw: unknown): ToolLimitValues {
  const source: Record<string, unknown> =
    typeof raw === 'object' && raw !== null ? { ...(raw as Record<string, unknown>) } : {};
  const values = {} as Record<ToolLimitKey, number>;
  for (const entry of TOOL_LIMIT_TABLE) {
    values[entry.key] = pick(source, entry.key);
  }
  if (values.commandTimeoutSeconds > values.commandMaxTimeoutSeconds) {
    values.commandTimeoutSeconds = values.commandMaxTimeoutSeconds;
  }
  const base: ToolLimitRaw = values;
  return Object.freeze({
    ...base,
    searchTimeoutMs: base.searchTimeoutSeconds * MS_PER_SECOND,
    searchMaxBytes: base.searchMaxMegabytes * BYTES_PER_MEGABYTE,
    searchMaxFileBytes: base.searchMaxFileKilobytes * BYTES_PER_KILOBYTE,
    readMaxBytes: base.readMaxMegabytes * BYTES_PER_MEGABYTE,
    commandTimeoutMs: base.commandTimeoutSeconds * MS_PER_SECOND,
    commandMaxTimeoutMs: base.commandMaxTimeoutSeconds * MS_PER_SECOND,
  });
}

export const DEFAULT_TOOL_LIMITS: ToolLimitValues = resolveToolLimits({});
