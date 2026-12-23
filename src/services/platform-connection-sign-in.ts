import { tokenSecretKey } from '../core/mcp/mcp-oauth';
import {
  MCP_OAUTH_CLIENT_SECRET_PREFIX,
  MCP_OAUTH_TYPED_SECRET_PREFIX,
} from '../core/mcp/mcp-oauth.constants';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { McpCredentialService } from './mcp-credential-service';
import type { McpSecretStore } from './mcp-oauth-service.types';

/** SecretStorage with its key list, which finds the clients registered per issuer. */
export interface PlatformSecretStore extends McpSecretStore {
  keys(): Thenable<string[]>;
}

type SavedTokens = Pick<McpCredentialService, 'delete' | 'has'>;

/** Whether a sign-in is saved. It says nothing about the server still accepting it. */
export async function hasPlatformSignIn(
  server: McpServerConfig,
  secrets: McpSecretStore,
  tokens: SavedTokens,
): Promise<boolean> {
  if (server.credential !== undefined) return tokens.has(server);
  if (server.transport !== 'http' || server.oauth === undefined) return true;
  return (await secrets.get(tokenSecretKey(server))) !== undefined;
}

/** `<prefix><name>.<digest>` exactly, so `a` never matches a server named `a.b`. */
function isClientKeyOf(key: string, name: string): boolean {
  return [MCP_OAUTH_CLIENT_SECRET_PREFIX, MCP_OAUTH_TYPED_SECRET_PREFIX].some((prefix) => {
    const start = `${prefix}${name}.`;
    return key.startsWith(start) && /^[0-9a-f]+$/u.test(key.slice(start.length));
  });
}

/** Deletes the pasted token, or the OAuth tokens and the client registered for them or its typed secret. */
export async function forgetPlatformSignIn(
  server: McpServerConfig,
  secrets: PlatformSecretStore,
  tokens: SavedTokens,
): Promise<void> {
  if (server.credential !== undefined) await tokens.delete(server);
  if (server.transport !== 'http' || server.oauth === undefined) return;
  await secrets.delete(tokenSecretKey(server));
  for (const key of await secrets.keys()) {
    if (isClientKeyOf(key, server.name)) await secrets.delete(key);
  }
}
