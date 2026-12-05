import type { McpContentSummary, McpServerConfig, McpToolSummary } from '../core/mcp/mcp.types';
import type { McpServerReport } from '../services/mcp-server-registry.types';

/** What the MCP runtime tool needs; `McpServerRegistry` is the implementation. */
export interface McpToolPort {
  servers(): Promise<McpServerReport>;
  /** The admitted configuration, read now; starts nothing. */
  server(name: string): Promise<McpServerConfig>;
  tools(server: string, signal?: AbortSignal, approved?: string): Promise<McpToolSummary[]>;
  call(
    server: string,
    tool: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
    signal?: AbortSignal,
    approved?: string,
  ): Promise<McpContentSummary>;
}
