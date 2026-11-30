import { isPublicIpAddress, isPublicUrlHost } from './network-address';

/**
 * Whether a host or address points inside the user's own machine or network.
 *
 * A plugin source that resolves there is a way to make the extension probe
 * intranet services or cloud metadata endpoints. Pure: DNS is somebody else's
 * job. The ranges live in `network-address.constants.ts`.
 */

/**
 * A resolved address, either family. Anything that is not a public address is
 * private, a resolver answer that is not an address at all included.
 */
export function isPrivateAddress(address: string): boolean {
  return !isPublicIpAddress(address);
}

/**
 * The literal host of a URL. `URL` has already folded decimal, octal and hex
 * IPv4 spellings (`2130706433`, `0177.1`, `0x7f.1`) to dotted form, so this sees
 * one canonical shape.
 */
export function isPrivateHostLiteral(url: URL): boolean {
  return !isPublicUrlHost(url.hostname);
}
