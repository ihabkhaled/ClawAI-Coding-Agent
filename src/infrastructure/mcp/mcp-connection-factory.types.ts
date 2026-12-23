import type { McpHttpServerConfig, McpServerConfig } from '../../core/mcp/mcp.types';
import type { BrowserResolver } from '../../sdk/browser-egress.types';
import type { McpFetch, McpTokenProvider } from './mcp-transport.types';

export interface McpConnectionDependencies {
  readonly clientVersion: string;
  readonly workspaceRoot: () => string | undefined;
  readonly tokens: (server: McpHttpServerConfig) => McpTokenProvider;
  /**
   * The token the user saved for exactly this server, or undefined when there is
   * none. Asked only for a server whose configuration has a `credential`.
   */
  readonly credentials?: ((server: McpServerConfig) => Promise<string | undefined>) | undefined;
  /** Replaces the whole network, its address check included: a host's own transport. */
  readonly fetch?: McpFetch;
  /** Resolves the server's name for the address check; the system resolver when left out. */
  readonly lookup?: BrowserResolver;
}
