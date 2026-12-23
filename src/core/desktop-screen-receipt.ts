import { createHash } from 'node:crypto';

import type { DesktopOperation } from './desktop-screen.schema';

function kept(key: string, value: unknown, salt: string): [string, string | number][] {
  if (key === 'operation') return [];
  if (key === 'text' && typeof value === 'string') {
    const hash = createHash('sha256').update(`${salt}\n${value}`).digest('hex');
    return [
      ['textLength', value.length],
      ['textHash', `sha256:${hash}`],
    ];
  }
  if (typeof value === 'string' || typeof value === 'number') return [[key, value]];
  return [[key, JSON.stringify(value)]];
}

/**
 * The arguments as the audit trail keeps them. Typed text becomes its length and a
 * hash salted per session, because a bare hash of a short word is the word.
 */
export function desktopReceiptArguments(
  operation: DesktopOperation,
  salt: string,
): Readonly<Record<string, string | number>> {
  return Object.fromEntries(
    Object.entries(operation).flatMap(([key, value]) => kept(key, value, salt)),
  );
}
