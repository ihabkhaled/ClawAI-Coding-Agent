import type {
  McpConfigLoad,
  McpServerConfig,
  McpServerOrigin,
  McpServerRefusal,
  McpSession,
} from '../core/mcp/mcp.types';

export interface McpRegistryDependencies {
  /** The user-level `clawAI.mcp.servers` setting, never the workspace value. */
  readonly userConfig: () => unknown;
  /** `.clawai/mcp.json`, parsed; `undefined` when the file does not exist. */
  readonly workspaceConfig: () => Promise<unknown>;
  /** The `mcpServers` block of `.clawai/policies/policy.json`. */
  readonly projectPolicy: () => Promise<unknown>;
  /** The `mcpServers` block of the managed organization policy. */
  readonly organizationPolicy: () => unknown;
  /** MCP servers enabled plugins declare; admitted by the same policy and trust rules. */
  readonly pluginConfig?: () => Promise<McpConfigLoad>;
  readonly workspaceTrusted: () => boolean;
  /**
   * Changes whenever the token saved for a server does, so a connection opened
   * with a replaced or deleted token is not used again. Never the token.
   */
  readonly credentialMark?: ((server: McpServerConfig) => Promise<string>) | undefined;
  readonly connect: (server: McpServerConfig, signal?: AbortSignal) => Promise<McpSession>;
}

export interface McpServerListing {
  readonly name: string;
  readonly origin: McpServerOrigin;
  readonly transport: McpServerConfig['transport'];
  /** The command for stdio, the URL for HTTP: what the user would recognise. */
  readonly target: string;
  readonly connected: boolean;
  readonly oauth: boolean;
  /** Present when the server signs in with a token the user saves. */
  readonly tokenRequired?: true;
}

export interface McpServerReport {
  readonly servers: readonly McpServerListing[];
  readonly refused: readonly McpServerRefusal[];
  readonly errors: readonly string[];
}
