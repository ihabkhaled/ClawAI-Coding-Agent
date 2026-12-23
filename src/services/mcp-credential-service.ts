import { createHash } from 'node:crypto';

import { mcpCredentialKey, mcpCredentialProblem } from '../core/mcp/mcp-credential';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { McpCredentialDependencies } from './mcp-credential-service.types';

/**
 * The tokens a user entered for MCP servers, one per exact server.
 *
 * The key covers the server's name, where it was declared, its address or whole
 * command and where the token goes (`mcpCredentialDigest`). A repository that
 * declares a server, or changes one, therefore finds no token: only the user
 * entering one for that very server creates it.
 */
export class McpCredentialService {
  constructor(private readonly deps: McpCredentialDependencies) {}

  /** Refuses a value that cannot be a token. The error never quotes it. */
  async set(server: McpServerConfig, value: string): Promise<void> {
    this.assertUsable(server);
    const token = value.trim();
    const problem = mcpCredentialProblem(token);
    if (problem !== undefined) throw new Error(`The MCP token was not saved: ${problem}`);
    await this.deps.secrets.store(this.key(server), token);
  }

  async has(server: McpServerConfig): Promise<boolean> {
    return (await this.read(server)) !== undefined;
  }

  async delete(server: McpServerConfig): Promise<void> {
    await this.deps.secrets.delete(this.key(server));
  }

  /** The token to send to exactly this server now, or undefined when none was entered. */
  async resolve(server: McpServerConfig): Promise<string | undefined> {
    this.assertUsable(server);
    return this.read(server);
  }

  /** Differs whenever the saved token does; kept in memory only, and not reversible. */
  async mark(server: McpServerConfig): Promise<string> {
    const token = await this.read(server);
    return token === undefined ? 'none' : createHash('sha256').update(token).digest('hex');
  }

  private key(server: McpServerConfig): string {
    return mcpCredentialKey(server, this.deps.workspaceRoot());
  }

  private async read(server: McpServerConfig): Promise<string | undefined> {
    if (server.credential === undefined) return undefined;
    const token = await this.deps.secrets.get(this.key(server));
    return token === undefined || mcpCredentialProblem(token) !== undefined ? undefined : token;
  }

  private assertUsable(server: McpServerConfig): void {
    if (server.credential === undefined) {
      throw new Error(`MCP server "${server.name}" is not configured with a token`);
    }
    if (server.origin !== 'user' && !this.deps.workspaceTrusted()) {
      throw new Error(
        `MCP server "${server.name}" is declared by this workspace, which is not trusted`,
      );
    }
  }
}
