import type { McpAuthorizationEndpoints } from './mcp.types';

/** What a `WWW-Authenticate: Bearer` answer asked for. Every field is the server's claim. */
export interface McpAuthChallenge {
  readonly error?: string | undefined;
  /** RFC 9728 section 5.1; only an admissible URL is kept. */
  readonly resourceMetadataUrl?: string | undefined;
  readonly scopes: readonly string[];
}

/** The part of RFC 9728 protected resource metadata a sign-in needs. */
export interface McpProtectedResource {
  readonly resource: string;
  /** The first authorization server listed. */
  readonly issuer: string;
  readonly scopes: readonly string[];
}

/** RFC 8414 or OpenID metadata, after its issuer and its PKCE support were checked. */
export interface McpAuthorizationServer extends McpAuthorizationEndpoints {
  readonly issuer: string;
  readonly registrationEndpoint?: string | undefined;
  /** RFC 9207: the server promises `iss` in every authorization response. */
  readonly sendsIssuer: boolean;
  readonly tokenAuthMethods?: readonly string[] | undefined;
}

export type McpClientAuthMethod = 'none' | 'client_secret_basic' | 'client_secret_post';

/** What ties a registered client to the server that issued it. */
export interface McpClientRegistration {
  readonly issuer: string;
  readonly redirectUri: string;
  /** Epoch milliseconds; absent when the secret does not expire. */
  readonly secretExpiresAt?: number | undefined;
}

/** The client a request speaks for. `registration` is absent for a configured client id. */
export interface McpOAuthClient {
  readonly clientId: string;
  readonly clientSecret?: string | undefined;
  readonly authMethod: McpClientAuthMethod;
  readonly registration?: McpClientRegistration | undefined;
}
