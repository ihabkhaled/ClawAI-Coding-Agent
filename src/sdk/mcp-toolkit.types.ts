import type { McpHttpServerConfig, McpServerConfig, McpSession } from '../core/mcp/mcp.types';
import type { McpTokenProvider } from '../infrastructure/mcp/mcp-transport.types';

/**
 * MCP servers a run may use.
 *
 * `config` has the same shape as the extension's MCP file: `{ "servers": {...} }`
 * or `{ "mcpServers": {...} }`. `policy` is the extension's server policy,
 * `{ allow: [...], deny: [...] }` over name, command and url; deny wins, and a
 * malformed policy denies everything. Servers are supplied by the caller, so
 * they count as user-declared and the workspace is treated as trusted.
 */
export interface AgentMcpOptions {
  readonly config: unknown;
  readonly policy?: unknown;
  /** Substituted in tests, or to reach a server by some other transport. */
  readonly connect?:
    ((server: McpServerConfig, signal?: AbortSignal) => Promise<McpSession>) | undefined;
  readonly clientVersion?: string | undefined;
  /**
   * Bearer tokens for servers configured with `oauth`. Without it such a server
   * is refused, because a headless run cannot sign in. A provider may refresh a
   * token but must not open a browser; `clawai --mcp-login` does the sign-in.
   */
  readonly tokens?: ((server: McpHttpServerConfig) => McpTokenProvider) | undefined;
  /**
   * The token for a server configured with `credential`, or undefined when there
   * is none; such a server is then refused. Return a value only for the exact
   * address or command it was meant for.
   */
  readonly credentials?: ((server: McpServerConfig) => Promise<string | undefined>) | undefined;
}
