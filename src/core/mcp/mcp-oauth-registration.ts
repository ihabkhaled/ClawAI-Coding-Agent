import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
  MCP_OAUTH_CLIENT_NAME,
  MCP_OAUTH_CLIENT_SECRET_PREFIX,
  MCP_OAUTH_CLIENT_URI,
  MCP_OAUTH_TYPED_SECRET_PREFIX,
  MCP_REGISTRATION_ERRORS,
} from './mcp-oauth.constants';

import type { McpClientAuthMethod, McpOAuthClient } from './mcp-oauth.types';
import type { McpHttpServerConfig, McpOAuthConfig } from './mcp.types';

const printable = z
  .string()
  .min(1)
  .max(4_096)
  .regex(/^[ -~]+$/u);

const authMethodSchema = z.enum(['none', 'client_secret_basic', 'client_secret_post']);

const registrationResponseSchema = z
  .object({
    client_id: printable,
    client_secret: printable.optional(),
    /** Seconds; zero means the secret does not expire. */
    client_secret_expires_at: z.number().int().nonnegative().max(253_402_300_799).optional(),
    token_endpoint_auth_method: z.string().max(100).optional(),
  })
  .loose();

const registrationErrorSchema = z.object({ error: z.enum(MCP_REGISTRATION_ERRORS) }).loose();

export const registeredClientSchema = z
  .object({
    clientId: printable,
    clientSecret: printable.optional(),
    authMethod: authMethodSchema,
    registration: z
      .object({
        issuer: z.string().min(1).max(2_048),
        redirectUri: z.string().min(1).max(4_096),
        secretExpiresAt: z.number().int().positive().optional(),
      })
      .strict(),
  })
  .strict();

/** A public client unless the server says it accepts only clients with a secret. */
export function preferredAuthMethod(offered: readonly string[] | undefined): McpClientAuthMethod {
  if (offered === undefined || offered.includes('none')) return 'none';
  if (offered.includes('client_secret_basic')) return 'client_secret_basic';
  if (offered.includes('client_secret_post')) return 'client_secret_post';
  throw new Error('MCP authorization server offers no client authentication this client supports');
}

/** How a client that has a secret sends it. Basic is the RFC 8414 default. */
export function secretAuthMethod(offered: readonly string[] | undefined): McpClientAuthMethod {
  if (offered === undefined || offered.includes('client_secret_basic')) {
    return 'client_secret_basic';
  }
  if (offered.includes('client_secret_post')) return 'client_secret_post';
  throw new Error('MCP authorization server does not accept a client secret');
}

/** RFC 7591 client metadata. `native` because the redirect is a loopback listener. */
export function registrationBody(input: {
  readonly redirectUri: string;
  readonly scopes: readonly string[];
  readonly authMethod: McpClientAuthMethod;
}): string {
  return JSON.stringify({
    client_name: MCP_OAUTH_CLIENT_NAME,
    client_uri: MCP_OAUTH_CLIENT_URI,
    application_type: 'native',
    redirect_uris: [input.redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: input.authMethod,
    ...(input.scopes.length === 0 ? {} : { scope: input.scopes.join(' ') }),
  });
}

/** Keeps the client and its secret only; a registration access token is dropped. */
export function parseRegistration(
  candidate: unknown,
  request: {
    readonly issuer: string;
    readonly redirectUri: string;
    readonly authMethod: McpClientAuthMethod;
  },
): McpOAuthClient {
  const parsed = registrationResponseSchema.safeParse(candidate);
  // The parser's own message could carry the answer, and the answer carries a secret.
  if (!parsed.success) throw new Error('MCP client registration answer is not valid');
  const answer = parsed.data;
  const secret = answer.client_secret;
  // RFC 7591: a method left out means `client_secret_basic` once there is a secret.
  const assumed =
    secret !== undefined && request.authMethod === 'none'
      ? 'client_secret_basic'
      : request.authMethod;
  const method = authMethodSchema.safeParse(answer.token_endpoint_auth_method ?? assumed);
  if (!method.success || (method.data !== 'none' && secret === undefined)) {
    throw new Error('MCP client registration asks for an authentication that is not supported');
  }
  const { issuer, redirectUri } = request;
  if (method.data === 'none') {
    return {
      clientId: answer.client_id,
      authMethod: 'none',
      registration: { issuer, redirectUri },
    };
  }
  const expiry = answer.client_secret_expires_at ?? 0;
  return {
    clientId: answer.client_id,
    clientSecret: secret,
    authMethod: method.data,
    registration: {
      issuer,
      redirectUri,
      ...(expiry === 0 ? {} : { secretExpiresAt: expiry * 1_000 }),
    },
  };
}

/** One of the four codes RFC 7591 defines, or nothing. */
export function registrationErrorCode(candidate: unknown): string | undefined {
  return registrationErrorSchema.safeParse(candidate).data?.error;
}

export function isClientUsable(client: McpOAuthClient, issuer: string, now: number): boolean {
  const { registration } = client;
  if (registration?.issuer !== issuer) return false;
  return registration.secretExpiresAt === undefined || registration.secretExpiresAt > now;
}

/** One client per server entry, server URL and issuer: a changed issuer finds none. */
export function clientSecretKey(server: McpHttpServerConfig, issuer: string): string {
  const identity = JSON.stringify([server.url, issuer]);
  const digest = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  return `${MCP_OAUTH_CLIENT_SECRET_PREFIX}${server.name}.${digest}`;
}

/**
 * A typed secret belongs to one client id, server and authorization server. The
 * configured endpoints count too: a changed token endpoint must find no secret.
 */
export function typedSecretKey(
  server: McpHttpServerConfig,
  oauth: McpOAuthConfig,
  issuer: string | undefined,
): string {
  const identity = JSON.stringify([
    server.origin,
    server.url,
    oauth.clientId,
    issuer,
    oauth.authorizationEndpoint,
    oauth.tokenEndpoint,
  ]);
  const digest = createHash('sha256').update(identity).digest('hex').slice(0, 32);
  return `${MCP_OAUTH_TYPED_SECRET_PREFIX}${server.name}.${digest}`;
}

function formEncoded(value: string): string {
  return new URLSearchParams({ v: value }).toString().slice(2);
}

/** How the client names itself at the token endpoint (RFC 6749 section 2.3.1). */
export function clientAuthentication(client: McpOAuthClient): {
  readonly headers: Readonly<Record<string, string>>;
  readonly parameters: Readonly<Record<string, string>>;
} {
  const secret = client.clientSecret;
  if (secret === undefined || client.authMethod === 'none') {
    return { headers: {}, parameters: { client_id: client.clientId } };
  }
  if (client.authMethod === 'client_secret_post') {
    return { headers: {}, parameters: { client_id: client.clientId, client_secret: secret } };
  }
  const pair = `${formEncoded(client.clientId)}:${formEncoded(secret)}`;
  return {
    headers: { Authorization: `Basic ${Buffer.from(pair, 'utf8').toString('base64')}` },
    parameters: {},
  };
}
