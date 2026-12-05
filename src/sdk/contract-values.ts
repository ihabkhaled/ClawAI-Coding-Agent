import { CONTRACT_FILE_HEADERS, CONTRACT_MAX_NAME_CHARS } from './contract-tool.constants';

import type { JsonRecord } from './contract-values.types';

export function record(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

export function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

export function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** A name from the file, flattened to one bounded line. */
export function label(value: string): string {
  return value.replace(/\p{C}+/gu, ' ').slice(0, CONTRACT_MAX_NAME_CHARS);
}

/** Adds a header from the file only when it cannot carry a credential or a placeholder. */
export function keepHeader(headers: Record<string, string>, name: unknown, value: unknown): void {
  const lower = typeof name === 'string' ? name.toLowerCase() : '';
  if (!CONTRACT_FILE_HEADERS.includes(lower)) return;
  if (typeof value !== 'string' || value.length > 200 || /[\r\n\0{}]/u.test(value)) return;
  headers[lower] = value;
}
