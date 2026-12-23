import { MAX_MCP_SERVER_NAME_LENGTH } from '../core/mcp/mcp.constants';

import { CLAWAI_SERVER_PREFIX } from './clawai-connections.constants';

import type { AgentSource, AgentToolsView } from '../backend/clawai-connections-client.types';
import type { McpConfigLoad, McpHttpServerConfig, McpServerConfig } from '../core/mcp/mcp.types';

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/u;

/** The server name of one source, or undefined when the platform's short name cannot make a legal one. */
export function connectionServerName(slug: string): string | undefined {
  const name = `${CLAWAI_SERVER_PREFIX}${slug}`;
  return name.length <= MAX_MCP_SERVER_NAME_LENGTH && NAME_PATTERN.test(name) ? name : undefined;
}

/**
 * One `plugin` origin server per source. It has no header, no credential and no OAuth block: the address
 * is the ClawAI server's own invoke route, shown to the user and matched by the organization policy like
 * any other address. Nothing here is a platform address, and no platform token exists on this machine.
 */
export function connectionServers(
  view: AgentToolsView,
  invokeUrl: string,
): { servers: McpHttpServerConfig[]; sources: Map<string, AgentSource> } {
  const servers: McpHttpServerConfig[] = [];
  const sources = new Map<string, AgentSource>();
  for (const source of view.sources) {
    const name = connectionServerName(source.slug);
    if (name === undefined || sources.has(name)) continue;
    sources.set(name, source);
    servers.push({ name, origin: 'plugin', transport: 'http', url: invokeUrl, headers: {} });
  }
  return { servers, sources };
}

export function connectionConfig(servers: readonly McpServerConfig[]): McpConfigLoad {
  return { servers, errors: [] };
}

/**
 * True only for a server this module made: plugin origin, our name prefix, the ClawAI invoke address and
 * a name in the current list. A repository file that names a server `clawai-github` is origin
 * `workspace`, so it never gets a session here and never reaches the user's connections.
 */
export function isConnectionServer(
  server: McpServerConfig,
  invokeUrl: string,
  known: ReadonlyMap<string, AgentSource>,
): boolean {
  return (
    server.origin === 'plugin' &&
    server.transport === 'http' &&
    server.url === invokeUrl &&
    server.name.startsWith(CLAWAI_SERVER_PREFIX) &&
    known.has(server.name)
  );
}
