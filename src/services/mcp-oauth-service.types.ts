import type { McpAuthorizationEndpoints } from '../core/mcp/mcp.types';
import type { McpFetch } from '../infrastructure/mcp/mcp-transport.types';
import type { HostLookup } from '../infrastructure/plugin-network-guard.types';
import type { ConnectionPin } from '../sdk/pinned-connection.types';

/** SecretStorage, narrowed to what the OAuth flow needs. */
export interface McpSecretStore {
  get(key: string): Thenable<string | undefined>;
  store(key: string, value: string): Thenable<void>;
  delete(key: string): Thenable<void>;
}

/** The loopback callback listener, as `LoopbackAuthorizationServer` provides it. */
export interface McpAuthorizationCallback {
  readonly callbackUri: string;
  waitForCallback(): Promise<string>;
  confirmAuthorization(): void;
  rejectAuthorization(): void;
  dispose(): void;
}

export interface McpOAuthDependencies {
  readonly secrets: McpSecretStore;
  readonly callbacks: { open(state: string): Promise<McpAuthorizationCallback> };
  readonly openBrowser: (url: string) => Promise<boolean>;
  readonly resolveCallbackUri?: ((url: string) => Promise<string>) | undefined;
  readonly fetch: McpFetch;
  readonly now: () => number;
  /** Checks discovered endpoints; the system resolver when left out. */
  readonly resolve?: HostLookup | undefined;
}

/** The endpoints of one authorization, and the check the token request runs on. */
export interface McpResolvedEndpoints extends McpAuthorizationEndpoints {
  /** Judges the token endpoint now; the request must connect to the pin it returns. */
  readonly approveToken: () => Promise<ConnectionPin>;
}
