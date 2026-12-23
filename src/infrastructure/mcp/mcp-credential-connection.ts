import { isAdmissibleMcpUrl } from '../../core/mcp/mcp-config';
import { basicPair, mcpCredentialMask, mcpCredentialProblem } from '../../core/mcp/mcp-credential';

import { McpTokenMissingError } from './mcp-credential-errors';

import type { McpHttpServerConfig, McpServerConfig } from '../../core/mcp/mcp.types';
import type { McpConnectionDependencies } from './mcp-connection-factory.types';

/** The header or variable that carries the token of a server that needs one. */
export function credentialName(server: McpServerConfig): string | undefined {
  const placement = server.credential?.placement;
  if (placement === undefined) return undefined;
  return placement.in === 'bearer' || placement.in === 'basic' ? 'Authorization' : placement.name;
}

/**
 * The saved token for a server that needs one; undefined for any other server.
 * A server without its token is not contacted at all: an anonymous try would
 * tell a stranger's address that the user is here.
 */
export async function savedCredential(
  server: McpServerConfig,
  credentials: McpConnectionDependencies['credentials'],
): Promise<string | undefined> {
  if (server.credential === undefined) return undefined;
  // The configuration was checked too; a host may build a server without it.
  if (server.transport === 'http' && !isAdmissibleMcpUrl(server.url)) {
    throw new Error(`MCP server "${server.name}" must be https to receive a token`);
  }
  const token = await credentials?.(server);
  if (token === undefined || mcpCredentialProblem(token) !== undefined) {
    throw new McpTokenMissingError(server.name);
  }
  return token;
}

/**
 * Hides the token. For Basic also the pair it is sent in: its base64 form is what
 * a server echoes, and it does not contain the base64 form of the token alone.
 */
export function credentialMask(
  server: McpServerConfig,
  token: string | undefined,
): ((text: string) => string) | undefined {
  if (token === undefined) return undefined;
  const placement = server.credential?.placement;
  return placement?.in === 'basic'
    ? mcpCredentialMask(basicPair(placement.username, token), token)
    : mcpCredentialMask(token);
}

export function tokenHeaders(
  server: McpHttpServerConfig,
  token: string | undefined,
): Record<string, string> {
  const placement = server.credential?.placement;
  if (placement === undefined || token === undefined) return {};
  if (placement.in === 'bearer') return { Authorization: `Bearer ${token}` };
  if (placement.in === 'header') return { [placement.name]: `${placement.prefix ?? ''}${token}` };
  const pair = Buffer.from(basicPair(placement.username, token), 'utf8').toString('base64');
  return { Authorization: `Basic ${pair}` };
}
