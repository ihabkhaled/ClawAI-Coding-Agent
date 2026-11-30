import { isIP } from 'node:net';

import {
  isCloudMetadataAddress,
  isCloudMetadataHost,
  isInternalHostname,
  isPublicIpAddress,
  unbracketHost,
} from '../../core/network-address';

import type { HostLookup } from '../plugin-network-guard.types';
import type { McpEndpointReach } from './mcp-oauth-endpoint-guard.types';

/** Where a URL leads. A name that does not resolve is `unknown`, never `public`. */
async function reachOf(value: string, lookup: HostLookup): Promise<McpEndpointReach> {
  const bare = unbracketHost(new URL(value).hostname);
  if (isCloudMetadataHost(bare)) return 'metadata';
  const literal = isIP(bare) !== 0;
  const addresses = literal ? [bare] : await lookup(bare).catch((): readonly string[] => []);
  if (addresses.some((address) => isCloudMetadataAddress(address))) return 'metadata';
  if (!literal && isInternalHostname(bare)) return 'inside';
  if (addresses.length === 0) return 'unknown';
  const open = addresses.filter((address) => isPublicIpAddress(address)).length;
  if (open === addresses.length) return 'public';
  return open === 0 ? 'inside' : 'mixed';
}

/**
 * Refuses an OAuth endpoint that an MCP server's own metadata chose, when it
 * would send the browser or the token request somewhere the server has no
 * business naming.
 *
 * The metadata is a remote server's answer, so a public server must name public
 * endpoints: otherwise it could make the extension post to a service on this
 * machine or network. A server that is itself inside the network (a local
 * server, a company one) may name endpoints inside. A metadata endpoint is
 * never allowed. Endpoints written in the configuration are not judged here.
 *
 * The request that follows resolves the name again, so a name that changes its
 * answer in between is not caught.
 */
export async function assertDiscoveredEndpoint(
  serverUrl: string,
  endpoint: string,
  lookup: HostLookup,
): Promise<void> {
  const reach = await reachOf(endpoint, lookup);
  if (reach === 'public') return;
  if (reach !== 'metadata' && (await reachOf(serverUrl, lookup)) === 'inside') return;
  throw new Error(
    `MCP authorization endpoint ${new URL(endpoint).hostname} is not a public address, so it was refused`,
  );
}
