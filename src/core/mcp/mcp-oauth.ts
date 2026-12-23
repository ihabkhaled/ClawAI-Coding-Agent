import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
  MCP_OAUTH_CALLBACK_HOST,
  MCP_OAUTH_CALLBACK_PATH,
  MCP_OAUTH_MAX_SCOPE_CHARACTERS,
  MCP_OAUTH_MAX_SCOPES,
} from './mcp-oauth.constants';
import { MCP_OAUTH_EXPIRY_MARGIN_MS, MCP_OAUTH_SECRET_PREFIX } from './mcp.constants';

import type {
  McpAuthorizationEndpoints,
  McpHttpServerConfig,
  McpOAuthConfig,
  McpTokenSet,
} from './mcp.types';

const tokenResponseSchema = z
  .object({
    access_token: z.string().min(1).max(16_384),
    token_type: z.string().max(40).optional(),
    refresh_token: z.string().min(1).max(16_384).optional(),
    expires_in: z.number().int().positive().max(31_536_000).optional(),
  })
  .loose();

export const storedTokenSetSchema = z
  .object({
    accessToken: z.string().min(1).max(16_384),
    refreshToken: z.string().min(1).max(16_384).optional(),
    expiresAt: z.number().int().positive().optional(),
    issuer: z.string().min(1).max(2_048).optional(),
    scopes: z
      .array(z.string().min(1).max(MCP_OAUTH_MAX_SCOPE_CHARACTERS))
      .max(MCP_OAUTH_MAX_SCOPES)
      .optional(),
  })
  .strict();

/** RFC 8707: the server's own URL, without a fragment, unless something better is known. */
export function resourceIndicator(
  server: McpHttpServerConfig,
  oauth: McpOAuthConfig,
  discovered?: string,
): string {
  return oauth.resource ?? discovered ?? server.url.replace(/#.*$/u, '');
}

/** The exact address to register with a provider that needs a fixed one (`oauth.callbackPort`). */
export function mcpRedirectAddress(callbackPort: number): string {
  return `http://${MCP_OAUTH_CALLBACK_HOST}:${String(callbackPort)}${MCP_OAUTH_CALLBACK_PATH}`;
}

/** Configured endpoints win; discovery fills only what the configuration left out. */
export function resolveAuthorizationEndpoints(
  oauth: McpOAuthConfig,
  discovered: McpAuthorizationEndpoints | undefined,
): McpAuthorizationEndpoints {
  const authorizationEndpoint = oauth.authorizationEndpoint ?? discovered?.authorizationEndpoint;
  const tokenEndpoint = oauth.tokenEndpoint ?? discovered?.tokenEndpoint;
  if (authorizationEndpoint === undefined || tokenEndpoint === undefined) {
    throw new Error('MCP authorization server metadata is unavailable');
  }
  return { authorizationEndpoint, tokenEndpoint };
}

/** Without a client id the server that issues one must be discovered. */
export function needsDiscovery(oauth: McpOAuthConfig): boolean {
  return (
    oauth.clientId === undefined ||
    oauth.authorizationEndpoint === undefined ||
    oauth.tokenEndpoint === undefined
  );
}

export function buildAuthorizationUrl(input: {
  readonly endpoint: string;
  readonly clientId: string;
  readonly resource: string;
  readonly scopes: readonly string[];
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly state: string;
}): string {
  const url = new URL(input.endpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', input.state);
  url.searchParams.set('resource', input.resource);
  if (input.scopes.length > 0) url.searchParams.set('scope', input.scopes.join(' '));
  return url.toString();
}

/** `client` is what `clientAuthentication` puts in the body. */
export function authorizationCodeBody(input: {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
  readonly resource: string;
  readonly client: Readonly<Record<string, string>>;
}): string {
  return new URLSearchParams({
    grant_type: 'authorization_code',
    code: input.code,
    code_verifier: input.codeVerifier,
    redirect_uri: input.redirectUri,
    resource: input.resource,
    ...input.client,
  }).toString();
}

export function refreshTokenBody(
  refreshToken: string,
  resource: string,
  client: Readonly<Record<string, string>>,
): string {
  return new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    resource,
    ...client,
  }).toString();
}

/**
 * A refresh response that omits `refresh_token` keeps the previous one, as
 * RFC 6749 section 6 allows the server to do.
 */
export function parseTokenResponse(
  candidate: unknown,
  now: number,
  previousRefreshToken?: string,
): McpTokenSet {
  const response = tokenResponseSchema.parse(candidate);
  if (response.token_type !== undefined && response.token_type.toLowerCase() !== 'bearer') {
    throw new Error('MCP authorization server issued a token type other than bearer');
  }
  const refreshToken = response.refresh_token ?? previousRefreshToken;
  return {
    accessToken: response.access_token,
    ...(refreshToken === undefined ? {} : { refreshToken }),
    ...(response.expires_in === undefined ? {} : { expiresAt: now + response.expires_in * 1_000 }),
  };
}

export function isTokenFresh(tokens: McpTokenSet, now: number): boolean {
  return tokens.expiresAt === undefined || tokens.expiresAt - MCP_OAUTH_EXPIRY_MARGIN_MS > now;
}

/**
 * Keyed by name, URL and the OAuth endpoints and client, so re-pointing a
 * server name at another URL, or a workspace file naming its own token
 * endpoint for the same URL, never hands a stored refresh token to a
 * different authority.
 */
export function tokenSecretKey(server: McpHttpServerConfig): string {
  const oauth = server.oauth;
  const identity = JSON.stringify([
    server.url,
    oauth?.clientId,
    oauth?.authorizationEndpoint,
    oauth?.tokenEndpoint,
    oauth?.resource,
  ]);
  const digest = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  return `${MCP_OAUTH_SECRET_PREFIX}${server.name}.${digest}`;
}
