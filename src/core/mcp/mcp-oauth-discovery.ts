import { z } from 'zod';

import { isAdmissibleMcpUrl } from './mcp-config';
import { splitScopes, unionScopes } from './mcp-oauth-scopes';
import {
  MCP_OAUTH_MAX_CHALLENGE_CHARACTERS,
  MCP_OPENID_METADATA_PATH,
  MCP_RESOURCE_METADATA_PATH,
} from './mcp-oauth.constants';
import { MCP_OAUTH_METADATA_PATH } from './mcp.constants';

import type {
  McpAuthChallenge,
  McpAuthorizationServer,
  McpProtectedResource,
} from './mcp-oauth.types';

const urlSchema = z.string().max(2_048).refine(isAdmissibleMcpUrl);

/** RFC 8414 section 2: an issuer has no query and no fragment. */
const issuerSchema = urlSchema.refine((value) => !/[?#]/u.test(value));

const protectedResourceSchema = z
  .object({
    resource: urlSchema,
    authorization_servers: z.array(issuerSchema).min(1).max(20),
    scopes_supported: z.array(z.string()).max(1_000).optional(),
  })
  .loose();

const authorizationServerSchema = z
  .object({
    issuer: issuerSchema,
    authorization_endpoint: urlSchema,
    token_endpoint: urlSchema,
    registration_endpoint: urlSchema.optional(),
    code_challenge_methods_supported: z.array(z.string()).max(20).optional(),
    authorization_response_iss_parameter_supported: z.boolean().optional(),
    token_endpoint_auth_methods_supported: z.array(z.string()).max(50).optional(),
  })
  .loose();

const BEARER_CHALLENGE = /(?:^|,)\s*Bearer(?:\s+|$)/iu;
const CHALLENGE_PARAMETER = /([A-Za-z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,"]+))\s*,?\s*/uy;

/** Reads the first Bearer challenge of a `WWW-Authenticate` header (RFC 6750, RFC 9728). */
export function parseBearerChallenge(header: string | null): McpAuthChallenge {
  if (header === null || header.length > MCP_OAUTH_MAX_CHALLENGE_CHARACTERS) return { scopes: [] };
  const start = BEARER_CHALLENGE.exec(header);
  if (start === null) return { scopes: [] };
  const parameters = new Map<string, string>();
  const reader = new RegExp(CHALLENGE_PARAMETER);
  reader.lastIndex = start.index + start[0].length;
  for (let match = reader.exec(header); match !== null; match = reader.exec(header)) {
    const name = (match[1] ?? '').toLowerCase();
    const value = match[2]?.replace(/\\(.)/gu, '$1') ?? match[3] ?? '';
    if (!parameters.has(name)) parameters.set(name, value);
  }
  const metadata = parameters.get('resource_metadata');
  return {
    scopes: splitScopes(parameters.get('scope')),
    error: parameters.get('error'),
    resourceMetadataUrl: urlSchema.safeParse(metadata).success ? metadata : undefined,
  };
}

/** RFC 9728 section 3.1: the address with the server's path first, then the root. */
export function protectedResourceMetadataUrls(serverUrl: string): readonly string[] {
  const { origin, pathname, search } = new URL(serverUrl);
  const root = `${origin}${MCP_RESOURCE_METADATA_PATH}`;
  const suffix = `${pathname.replace(/\/$/u, '')}${search}`;
  return suffix === '' ? [root] : [`${root}${suffix}`, root];
}

/** The order the MCP specification fixes for an issuer with and without a path. */
export function authorizationServerMetadataUrls(issuer: string): readonly string[] {
  const { origin, pathname } = new URL(issuer);
  const path = pathname.replace(/\/$/u, '');
  const inserted = [
    `${origin}${MCP_OAUTH_METADATA_PATH}${path}`,
    `${origin}${MCP_OPENID_METADATA_PATH}${path}`,
  ];
  return path === '' ? inserted : [...inserted, `${origin}${path}${MCP_OPENID_METADATA_PATH}`];
}

/** The resource is the server itself, or a parent path of it on the same origin. */
function coversServer(resource: string, serverUrl: string): boolean {
  const parent = new URL(resource);
  const server = new URL(serverUrl);
  const base = parent.pathname.replace(/\/$/u, '');
  return (
    parent.origin === server.origin &&
    parent.hash === '' &&
    (server.pathname === base || server.pathname.startsWith(`${base}/`))
  );
}

/**
 * `undefined` when the answer is not protected resource metadata, which is what
 * a site that answers every path with a page sends. Metadata that describes
 * another server is an error: a token asked for it would be a token for someone else.
 */
export function parseProtectedResource(
  candidate: unknown,
  serverUrl: string,
): McpProtectedResource | undefined {
  const parsed = protectedResourceSchema.safeParse(candidate);
  if (!parsed.success) return undefined;
  const issuer = parsed.data.authorization_servers[0];
  if (issuer === undefined) return undefined;
  if (!coversServer(parsed.data.resource, serverUrl)) {
    throw new Error('MCP protected resource metadata describes a different server');
  }
  return {
    resource: parsed.data.resource,
    issuer,
    scopes: unionScopes(parsed.data.scopes_supported ?? []),
  };
}

/** Whether a JSON answer claims to be authorization server metadata at all. */
export function isAuthorizationServerDocument(candidate: unknown): boolean {
  return typeof candidate === 'object' && candidate !== null && 'issuer' in candidate;
}

/**
 * The issuer must be exactly the one asked for (RFC 8414 section 3.3), so one
 * server cannot speak for another, and S256 must be offered: without the field a
 * server does not support PKCE, and the specification says to stop.
 */
export function parseAuthorizationServer(
  candidate: unknown,
  issuer: string,
): McpAuthorizationServer {
  const metadata = authorizationServerSchema.parse(candidate);
  if (metadata.issuer !== issuer) {
    throw new Error('MCP authorization server metadata names a different issuer');
  }
  if (metadata.code_challenge_methods_supported?.includes('S256') !== true) {
    throw new Error('MCP authorization server does not offer PKCE with S256, so it was refused');
  }
  return {
    issuer,
    authorizationEndpoint: metadata.authorization_endpoint,
    tokenEndpoint: metadata.token_endpoint,
    registrationEndpoint: metadata.registration_endpoint,
    sendsIssuer: metadata.authorization_response_iss_parameter_supported === true,
    tokenAuthMethods: metadata.token_endpoint_auth_methods_supported,
  };
}

/** RFC 9207 section 2.4, compared as plain strings with no normalization. */
export function assertResponseIssuer(
  expected: { readonly issuer?: string | undefined; readonly sendsIssuer: boolean },
  received: string | undefined,
): void {
  if (expected.issuer === undefined) return;
  if (received === undefined ? expected.sendsIssuer : received !== expected.issuer) {
    throw new Error('MCP authorization answer did not come from the expected authorization server');
  }
}
