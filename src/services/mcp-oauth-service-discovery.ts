import { resolveAuthorizationEndpoints, resourceIndicator } from '../core/mcp/mcp-oauth';
import {
  authorizationServerMetadataUrls,
  isAuthorizationServerDocument,
  parseAuthorizationServer,
  parseBearerChallenge,
  parseProtectedResource,
  protectedResourceMetadataUrls,
} from '../core/mcp/mcp-oauth-discovery';
import {
  approveConfiguredMcpUrl,
  approveDiscoveredEndpoint,
  assertDiscoveredEndpoint,
} from '../infrastructure/mcp/mcp-oauth-endpoint-guard';
import { oauthDeadline, readOAuthJson } from '../infrastructure/mcp/mcp-oauth-response';

import type {
  McpAuthChallenge,
  McpAuthorizationServer,
  McpProtectedResource,
} from '../core/mcp/mcp-oauth.types';
import type { McpHttpServerConfig, McpOAuthConfig } from '../core/mcp/mcp.types';
import type { McpEndpointApproval } from '../infrastructure/mcp/mcp-oauth-endpoint-guard.types';
import type { ConnectionPin } from '../sdk/pinned-connection.types';
import type {
  McpDiscovery,
  McpDiscoveryAnswer,
  McpOAuthNetwork,
  McpResolvedEndpoints,
} from './mcp-oauth-service.types';

/**
 * A discovery address is a guess, and a site may redirect one to its sign-in
 * page. `manual` hands the redirect back; it reads as "nothing here" and is
 * never followed.
 */
async function get(
  discovery: McpDiscovery,
  url: string,
  pin: ConnectionPin,
): Promise<McpDiscoveryAnswer> {
  const init: RequestInit = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'manual',
    signal: oauthDeadline(discovery.signal),
  };
  const response = await discovery.network.fetch(url, init, pin);
  if (response.ok) return { status: response.status, json: await readOAuthJson(response) };
  await response.body?.cancel();
  return { status: response.status };
}

/**
 * Asks the server without a token, for the challenge it answers with. Used when
 * no refused request led here: a refresh before a call, and `--mcp-login`. It
 * carries none of the configured headers.
 */
async function askForChallenge(discovery: McpDiscovery): Promise<McpAuthChallenge> {
  const init: RequestInit = {
    method: 'GET',
    headers: { Accept: 'text/event-stream' },
    redirect: 'manual',
    signal: oauthDeadline(discovery.signal),
  };
  const response = await discovery.network.fetch(discovery.server.url, init, discovery.own.pin);
  const header = response.status === 401 ? response.headers.get('www-authenticate') : null;
  await response.body?.cancel();
  return parseBearerChallenge(header);
}

/** The server's own origin was judged already; any other address is the server's claim. */
async function approve(discovery: McpDiscovery, url: string): Promise<McpEndpointApproval> {
  const { network, own, server } = discovery;
  if (new URL(url).origin === new URL(server.url).origin) return own;
  return approveDiscoveredEndpoint(own.reach, url, network.lookup);
}

async function resourceAt(
  discovery: McpDiscovery,
  url: string,
): Promise<McpProtectedResource | undefined> {
  const { pin } = await approve(discovery, url);
  const { status, json } = await get(discovery, url, pin);
  // An outage is not "no metadata": going on could sign in somewhere else.
  if (status >= 500) throw new Error('MCP protected resource metadata is unavailable');
  return parseProtectedResource(json, discovery.server.url);
}

/** RFC 9728: the address in the challenge is the only one used when there is one. */
async function protectedResource(
  discovery: McpDiscovery,
  hint: string | undefined,
): Promise<McpProtectedResource | undefined> {
  if (hint !== undefined) {
    const named = await resourceAt(discovery, hint);
    if (named === undefined) throw new Error('MCP protected resource metadata is unavailable');
    return named;
  }
  for (const url of protectedResourceMetadataUrls(discovery.server.url)) {
    const found = await resourceAt(discovery, url);
    if (found !== undefined) return found;
  }
  return undefined;
}

async function authorizationServer(
  discovery: McpDiscovery,
  issuer: string,
  pin: ConnectionPin,
): Promise<McpAuthorizationServer> {
  for (const url of authorizationServerMetadataUrls(issuer)) {
    const { json } = await get(discovery, url, pin);
    if (isAuthorizationServerDocument(json)) return parseAuthorizationServer(json, issuer);
  }
  throw new Error('MCP authorization server metadata is unavailable');
}

async function configuredPin(endpoint: string, network: McpOAuthNetwork): Promise<ConnectionPin> {
  return (await approveConfiguredMcpUrl(endpoint, network.lookup)).pin;
}

/**
 * Both endpoints and the client are written down, so nothing is discovered. This
 * is the way in for a provider whose own metadata breaks the rules, such as an
 * issuer that differs by a slash; the rules are not bent for it.
 */
export function configuredEndpoints(
  network: McpOAuthNetwork,
  server: McpHttpServerConfig,
  oauth: McpOAuthConfig,
  challenge: McpAuthChallenge | undefined,
): McpResolvedEndpoints {
  const configured = resolveAuthorizationEndpoints(oauth, undefined);
  return {
    ...configured,
    resource: resourceIndicator(server, oauth),
    scopes: challenge?.scopes ?? [],
    sendsIssuer: false,
    fromServerOrigin: false,
    approveToken: () => configuredPin(configured.tokenEndpoint, network),
  };
}

/** A client registered with the discovered server must not speak to another one. */
function assertClientNamed(server: McpHttpServerConfig, oauth: McpOAuthConfig): void {
  if (oauth.clientId !== undefined) return;
  if (oauth.authorizationEndpoint !== undefined || oauth.tokenEndpoint !== undefined) {
    throw new Error(`MCP server "${server.name}" names an OAuth endpoint, so it needs a clientId`);
  }
  if (oauth.clientSecretRequired === true) {
    throw new Error(`MCP server "${server.name}" asks for a client secret, so it needs a clientId`);
  }
}

/**
 * Finds the authorization server of an MCP server the way the MCP specification
 * orders it: the challenge, then the protected resource metadata, then the
 * authorization server's own metadata. A server older than protected resource
 * metadata is its own issuer, at its origin.
 */
export async function discoverEndpoints(
  network: McpOAuthNetwork,
  server: McpHttpServerConfig,
  oauth: McpOAuthConfig,
  challenge: McpAuthChallenge | undefined,
  signal?: AbortSignal,
): Promise<McpResolvedEndpoints> {
  assertClientNamed(server, oauth);
  const own = await approveConfiguredMcpUrl(server.url, network.lookup);
  const discovery: McpDiscovery = { network, server, own, signal };
  const asked = challenge ?? (await askForChallenge(discovery));
  const resource = await protectedResource(discovery, asked.resourceMetadataUrl);
  const issuer = resource?.issuer ?? new URL(server.url).origin;
  const issuerApproval = await approve(discovery, issuer);
  const metadata = await authorizationServer(discovery, issuer, issuerApproval.pin);
  const resolved = resolveAuthorizationEndpoints(oauth, metadata);
  const judge = (endpoint: string): Promise<ConnectionPin> =>
    assertDiscoveredEndpoint(issuerApproval.reach, endpoint, network.lookup);
  // Only what discovery filled in is judged; configured endpoints are the configuration's.
  if (oauth.authorizationEndpoint === undefined) await judge(resolved.authorizationEndpoint);
  if (oauth.tokenEndpoint === undefined) await judge(resolved.tokenEndpoint);
  const { registrationEndpoint } = metadata;
  return {
    ...resolved,
    issuer,
    sendsIssuer: metadata.sendsIssuer,
    tokenAuthMethods: metadata.tokenAuthMethods,
    fromServerOrigin: resource === undefined,
    resource: resourceIndicator(server, oauth, resource?.resource),
    scopes: asked.scopes.length > 0 ? asked.scopes : (resource?.scopes ?? []),
    // Judged again when it is used: the browser sign-in in between takes minutes.
    approveToken: () =>
      oauth.tokenEndpoint === undefined
        ? judge(resolved.tokenEndpoint)
        : configuredPin(resolved.tokenEndpoint, network),
    ...(registrationEndpoint === undefined
      ? {}
      : {
          registration: {
            endpoint: registrationEndpoint,
            approve: () => judge(registrationEndpoint),
          },
        }),
  };
}
