import type { McpAuthChallenge } from '../core/mcp/mcp-oauth.types';
import type {
  McpAuthorizationEndpoints,
  McpHttpServerConfig,
  McpOAuthConfig,
} from '../core/mcp/mcp.types';
import type { McpEndpointApproval } from '../infrastructure/mcp/mcp-oauth-endpoint-guard.types';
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
  /** RFC 9207 `iss` of the accepted callback; absent when the server sent none. */
  readonly responseIssuer?: string | undefined;
  waitForCallback(): Promise<string>;
  confirmAuthorization(): void;
  rejectAuthorization(): void;
  dispose(): void;
}

/** What the user sees before the browser opens and before anything is registered. */
export interface McpSignInRequest {
  readonly server: string;
  readonly url: string;
  /** Host and port of the page the browser will open. */
  readonly signInHost: string;
  /** What to register with the provider; only for a client the user created. */
  readonly redirectUri?: string | undefined;
  /** Scopes beyond the last sign-in, in the server's words; empty for an ordinary sign-in. */
  readonly addedScopes: readonly string[];
}

export interface McpClientSecretRequest {
  readonly server: McpHttpServerConfig;
  readonly clientId: string;
  /** The only host the secret is sent to. */
  readonly tokenHost: string;
}

/** The network under OAuth, and the resolver every address is judged with. */
export interface McpOAuthNetwork {
  readonly fetch: McpFetch;
  readonly lookup: HostLookup;
}

export interface McpOAuthDependencies {
  readonly secrets: McpSecretStore;
  /** Without a port the system chooses one. */
  readonly callbacks: {
    open(state: string, port?: number): Promise<McpAuthorizationCallback>;
  };
  readonly openBrowser: (url: string) => Promise<boolean>;
  readonly resolveCallbackUri?: ((url: string) => Promise<string>) | undefined;
  readonly fetch: McpFetch;
  readonly now: () => number;
  /** Checks discovered endpoints; the system resolver when left out. */
  readonly resolve?: HostLookup | undefined;
  /** Required, so no host can open a sign-in page the user was not told about. */
  readonly confirmSignIn: (request: McpSignInRequest) => Promise<boolean>;
  /** Asks for a client secret in a password box; undefined when the user backed out. */
  readonly askClientSecret?:
    ((request: McpClientSecretRequest) => Promise<string | undefined>) | undefined;
}

/** Where a client may register itself, judged again when it is used. */
export interface McpRegistrationEndpoint {
  readonly endpoint: string;
  readonly approve: () => Promise<ConnectionPin>;
}

/** The endpoints of one authorization, and the check the token request runs on. */
export interface McpResolvedEndpoints extends McpAuthorizationEndpoints {
  /** Judges the token endpoint now; the request must connect to the pin it returns. */
  readonly approveToken: () => Promise<ConnectionPin>;
  /** Absent when both endpoints were configured, so no metadata named one. */
  readonly issuer?: string | undefined;
  /** RFC 9207: a response without `iss` must be refused. */
  readonly sendsIssuer: boolean;
  /** The metadata came from the MCP server's own origin, not from a resource document. */
  readonly fromServerOrigin: boolean;
  readonly resource: string;
  /** RFC 8414 `token_endpoint_auth_methods_supported`; absent when nothing said. */
  readonly tokenAuthMethods?: readonly string[] | undefined;
  /** What to ask for when the configuration names no scopes. */
  readonly scopes: readonly string[];
  readonly registration?: McpRegistrationEndpoint | undefined;
}

/** Why a browser sign-in starts. */
export interface McpSignInReason {
  readonly challenge: McpAuthChallenge | undefined;
  /** Scopes to keep asking for. */
  readonly granted: readonly string[];
  readonly addedScopes: readonly string[];
}

/** What one sign-in needs a client for. */
export interface McpClientRequest {
  readonly server: McpHttpServerConfig;
  readonly oauth: McpOAuthConfig;
  readonly endpoints: McpResolvedEndpoints;
  readonly redirectUri: string;
  readonly scopes: readonly string[];
  readonly signal: AbortSignal | undefined;
}

/** One discovery's view of the MCP server: how it was judged, and who is asking. */
export interface McpDiscovery {
  readonly network: McpOAuthNetwork;
  readonly server: McpHttpServerConfig;
  readonly own: McpEndpointApproval;
  readonly signal: AbortSignal | undefined;
}

export interface McpDiscoveryAnswer {
  readonly status: number;
  /** Absent when the answer was a refusal, a redirect or not JSON. */
  readonly json?: unknown;
}
