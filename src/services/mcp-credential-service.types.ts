import type { McpSecretStore } from './mcp-oauth-service.types';

export interface McpCredentialDependencies {
  /** SecretStorage; the only place a value is ever written. */
  readonly secrets: McpSecretStore;
  readonly workspaceRoot: () => string | undefined;
  readonly workspaceTrusted: () => boolean;
}
