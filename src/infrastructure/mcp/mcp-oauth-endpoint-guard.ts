import { isIP } from 'node:net';

import {
  isCloudMetadataAddress,
  isCloudMetadataHost,
  isInternalHostname,
  isPublicIpAddress,
  unbracketHost,
} from '../../core/network-address';
import { classifyAddress } from '../../sdk/http-address';

import type { BrowserResolver } from '../../sdk/browser-egress.types';
import type { ConnectionPin } from '../../sdk/pinned-connection.types';
import type { McpEndpointApproval, McpEndpointReach } from './mcp-oauth-endpoint-guard.types';

/** Where a URL leads, and the addresses that were judged to say so. */
async function judge(value: string, lookup: BrowserResolver): Promise<McpEndpointApproval> {
  const bare = unbracketHost(new URL(value).hostname);
  const literal = isIP(bare) !== 0;
  const addresses = literal ? [bare] : await lookup(bare).catch((): readonly string[] => []);
  return { reach: reachOf(bare, literal, addresses), pin: { addresses } };
}

/** A name that does not resolve is `unknown`, never `public`. */
function reachOf(host: string, literal: boolean, addresses: readonly string[]): McpEndpointReach {
  if (isCloudMetadataHost(host)) return 'metadata';
  if (addresses.some((address) => isCloudMetadataAddress(address))) return 'metadata';
  if (!literal && isInternalHostname(host)) return 'inside';
  if (addresses.length === 0) return 'unknown';
  const open = addresses.filter((address) => isPublicIpAddress(address)).length;
  if (open === addresses.length) return 'public';
  return open === 0 ? 'inside' : 'mixed';
}

/**
 * Approves a URL the configuration names: the MCP server, its metadata address
 * and any endpoint written beside it. Such a server may be inside the network.
 * It may never be a metadata endpoint, whatever its name resolves to, and plain
 * http must stay on this machine, because the bearer token travels with it.
 *
 * The request must connect to the pin returned here. An https name that did not
 * resolve has an empty one, so only a proxy can carry the request; plain http
 * to such a name is refused.
 */
export async function approveConfiguredMcpUrl(
  value: string,
  lookup: BrowserResolver,
): Promise<McpEndpointApproval> {
  const approval = await judge(value, lookup);
  const { protocol, hostname } = new URL(value);
  if (approval.reach === 'metadata') {
    throw new Error(`MCP address ${hostname} is a cloud metadata endpoint, so it was refused`);
  }
  // No answer is not loopback: with nothing to pin, a proxy would take the token elsewhere.
  const { addresses } = approval.pin;
  const loopback =
    addresses.length > 0 && addresses.every((address) => classifyAddress(address) === 'loopback');
  if (protocol === 'http:' && !loopback) {
    throw new Error(
      `MCP address ${hostname} is plain http but does not resolve to the loopback interface only, so it was refused`,
    );
  }
  return approval;
}

/**
 * Approves an OAuth endpoint that an MCP server's own metadata chose, or refuses
 * one that would send the browser or the token request somewhere the server has
 * no business naming.
 *
 * The metadata is a remote server's answer, so a public server must name public
 * endpoints: otherwise it could make the extension post to a service on this
 * machine or network. A server that is itself inside the network (a local
 * server, a company one) may name endpoints inside. A metadata endpoint is
 * never allowed. Endpoints written in the configuration are not judged here.
 *
 * `serverReach` is what the lookup behind the metadata request said, so a server
 * cannot look public while it is read and inside while its answer is judged. The
 * request to the endpoint must connect to the pin returned. The authorization
 * page is opened by the user's browser, which resolves the name itself.
 *
 * The same rule judges each step of a chain: the server names an authorization
 * server, and that one names its endpoints, each held to the reach of its namer.
 */
export async function approveDiscoveredEndpoint(
  serverReach: McpEndpointReach,
  endpoint: string,
  lookup: BrowserResolver,
): Promise<McpEndpointApproval> {
  const approval = await judge(endpoint, lookup);
  const { reach } = approval;
  if (reach === 'public' || (reach !== 'metadata' && serverReach === 'inside')) return approval;
  throw new Error(
    `MCP authorization endpoint ${new URL(endpoint).hostname} is not a public address, so it was refused`,
  );
}

/** `approveDiscoveredEndpoint` for a caller that needs only where to connect. */
export async function assertDiscoveredEndpoint(
  serverReach: McpEndpointReach,
  endpoint: string,
  lookup: BrowserResolver,
): Promise<ConnectionPin> {
  return (await approveDiscoveredEndpoint(serverReach, endpoint, lookup)).pin;
}
