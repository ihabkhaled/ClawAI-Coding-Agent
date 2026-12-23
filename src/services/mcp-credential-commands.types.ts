import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { McpCredentialService } from './mcp-credential-service';
import type { McpServerRegistry } from './mcp-server-registry';

export interface McpCredentialCommandDependencies {
  readonly credentials: McpCredentialService;
  readonly registry: Pick<McpServerRegistry, 'server' | 'servers'>;
  /** The lines the approval card shows for a server: origin, address or command. */
  readonly describe: (server: McpServerConfig) => string;
}
