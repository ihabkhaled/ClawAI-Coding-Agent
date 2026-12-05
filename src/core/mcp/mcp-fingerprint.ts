import { createHash } from 'node:crypto';

import type { McpServerConfig } from './mcp.types';

/**
 * `JSON.stringify` serializes object keys in insertion order, so the same
 * config built with fields in a different order would otherwise hash
 * differently and falsely trip a restart/re-approval. Sorting keys at every
 * level makes the fingerprint depend only on the config's content.
 */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    // Matches plain `JSON.stringify`, which drops keys whose value is
    // `undefined` instead of rendering them: an explicit `undefined` must
    // fingerprint the same as the field being absent.
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    const entries = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Everything that decides what a server starts or where it connects. */
export function mcpServerFingerprint(server: McpServerConfig): string {
  return createHash('sha256').update(stableStringify(server)).digest('hex');
}
