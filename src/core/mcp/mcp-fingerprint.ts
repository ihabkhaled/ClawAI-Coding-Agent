import { createHash } from 'node:crypto';

import type { McpServerConfig } from './mcp.types';

/** Everything that decides what a server starts or where it connects. */
export function mcpServerFingerprint(server: McpServerConfig): string {
  return createHash('sha256').update(JSON.stringify(server)).digest('hex');
}
