import { mcpCredentialDigest } from '../../core/mcp/mcp-credential';

import type { McpServerConfig } from '../../core/mcp/mcp.types';
import type { AgentMcpOptions } from '../../sdk/mcp-toolkit.types';
import type { HeadlessEnvironment } from '../headless-args.types';

/** 80 bits of the digest: too many to find another server with the same name. */
const DIGEST_CHARACTERS = 20;

/**
 * The environment variable the CLI reads a server's token from.
 *
 * Its name ends in a digest of the server's address or exact command, the same
 * one the editor keys SecretStorage with. A changed config file therefore asks
 * for another variable, and the token already set is not sent to the new address.
 */
export function mcpCredentialVariable(server: McpServerConfig, workspaceRoot: string): string {
  const name = server.name.toUpperCase().replace(/[^A-Z0-9]/gu, '_');
  const digest = mcpCredentialDigest(server, workspaceRoot).slice(0, DIGEST_CHARACTERS);
  return `CLAWAI_MCP_TOKEN_${name}_${digest.toUpperCase()}`;
}

/** What to do about a missing token. Names the variable, never a value. */
export function mcpCredentialHint(server: McpServerConfig, workspaceRoot: string): string {
  const variable = mcpCredentialVariable(server, workspaceRoot);
  return `MCP server "${server.name}" signs in with a token. Put the token in the environment variable ${variable} and run again. The name changes when the server's address or command changes.`;
}

/** MCP options for a run, with tokens read from the environment. Never from an argument. */
export function withMcpCredentials(
  mcp: AgentMcpOptions,
  environment: HeadlessEnvironment,
  workspaceRoot: string,
): AgentMcpOptions {
  return {
    ...mcp,
    credentials: (server) => {
      const token = environment[mcpCredentialVariable(server, workspaceRoot)]?.trim();
      return token === undefined || token === ''
        ? Promise.reject(new Error(mcpCredentialHint(server, workspaceRoot)))
        : Promise.resolve(token);
    },
  };
}
