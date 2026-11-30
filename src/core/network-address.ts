import { BlockList, isIP, isIPv4, isIPv6 } from 'node:net';

import {
  CLOUD_METADATA_HOSTNAMES,
  CLOUD_METADATA_IPV4_ADDRESSES,
  CLOUD_METADATA_IPV6_ADDRESSES,
  GLOBAL_UNICAST_IPV6_SUBNET,
  INTERNAL_HOSTNAME_SUFFIXES,
  IPV6_ADDRESS_GROUPS,
  LOOPBACK_HOSTNAMES,
  NON_PUBLIC_IPV4_SUBNETS,
  NON_PUBLIC_IPV6_SUBNETS,
} from './network-address.constants';
import { trimTrailing } from './trim-characters';

/**
 * Judges a destination address or host name for the request forgery guards.
 *
 * IPv6 is judged on its bytes, never on its text: `::ffff:7f00:1`,
 * `::ffff:127.0.0.1` and `0:0:0:0:0:ffff:7f00:1` are one address. These checks
 * see the string they are given and resolve nothing: a caller that can resolve
 * must check every answer, and connect to the address it checked.
 */

function blockList(
  family: 'ipv4' | 'ipv6',
  subnets: readonly (readonly [string, number])[],
): BlockList {
  const list = new BlockList();
  for (const [network, prefix] of subnets) list.addSubnet(network, prefix, family);
  return list;
}

const NON_PUBLIC_V4 = blockList('ipv4', NON_PUBLIC_IPV4_SUBNETS);
const NON_PUBLIC_V6 = blockList('ipv6', NON_PUBLIC_IPV6_SUBNETS);
const GLOBAL_V6 = blockList('ipv6', [GLOBAL_UNICAST_IPV6_SUBNET]);

/** Strips the brackets `URL.hostname` keeps around an IPv6 literal. */
export function unbracketHost(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

/** An address without brackets or an IPv6 zone. */
function bareAddress(address: string): string {
  return unbracketHost(address).split('%')[0] ?? '';
}

/** Rewrites a dotted IPv4 tail (`::ffff:1.2.3.4`) as two hex groups. */
function hexTail(address: string): string {
  const tail = address.slice(address.lastIndexOf(':') + 1);
  if (!isIPv4(tail)) return address;
  const [a = 0, b = 0, c = 0, d = 0] = tail.split('.').map(Number);
  const high = (a * 256 + b).toString(16);
  const low = (c * 256 + d).toString(16);
  return `${address.slice(0, address.length - tail.length)}${high}:${low}`;
}

function splitGroups(text: string): string[] {
  return text === '' ? [] : text.split(':');
}

/** The 16 bytes of an IPv6 address in any textual spelling, or undefined. */
export function ipv6Bytes(address: string): readonly number[] | undefined {
  const bare = bareAddress(address);
  if (!isIPv6(bare)) return undefined;
  const halves = hexTail(bare.toLowerCase()).split('::');
  const head = splitGroups(halves[0] ?? '');
  const rest = splitGroups(halves[1] ?? '');
  const fill = Math.max(0, IPV6_ADDRESS_GROUPS - head.length - rest.length);
  const groups =
    halves.length > 1 ? [...head, ...new Array<string>(fill).fill('0'), ...rest] : head;
  if (groups.length !== IPV6_ADDRESS_GROUPS) return undefined;
  return groups.flatMap((group) => {
    const value = Number.parseInt(group, 16);
    return [value >> 8, value & 0xff];
  });
}

function startsWithBytes(bytes: readonly number[], prefix: readonly number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function zeros(count: number): number[] {
  return new Array<number>(count).fill(0);
}

/** `::ffff:0:0/96`: a socket opened to it is a plain IPv4 connection. */
export function isMappedIpv4(bytes: readonly number[]): boolean {
  return startsWithBytes(bytes, [...zeros(10), 0xff, 0xff]);
}

/** `64:ff9b::/96`, the well-known NAT64 prefix: a translator forwards it to the IPv4 tail. */
function isWellKnownNat64(bytes: readonly number[]): boolean {
  return startsWithBytes(bytes, [0, 0x64, 0xff, 0x9b, ...zeros(8)]);
}

/** `64:ff9b:1::/48`, the local-use NAT64 prefix. */
function isLocalNat64(bytes: readonly number[]): boolean {
  return startsWithBytes(bytes, [0, 0x64, 0xff, 0x9b, 0, 1]);
}

/** `::/96` (compatible) and `::ffff:0:0:0/96` (translated). */
function isLegacyWrapper(bytes: readonly number[]): boolean {
  return (
    startsWithBytes(bytes, zeros(12)) || startsWithBytes(bytes, [...zeros(8), 0xff, 0xff, 0, 0])
  );
}

/** The IPv4 address a mapped, NAT64, compatible, translated or 6to4 address carries. */
export function carriedIpv4(bytes: readonly number[]): string | undefined {
  if (isMappedIpv4(bytes) || isWellKnownNat64(bytes) || isLegacyWrapper(bytes)) {
    return bytes.slice(12).join('.');
  }
  return startsWithBytes(bytes, [0x20, 0x02]) ? bytes.slice(2, 6).join('.') : undefined;
}

/**
 * True only for a routable public address. A string that is not an IP address (a
 * name, a decimal or hex IPv4 spelling) is not public: this fails closed.
 */
export function isPublicIpAddress(address: string): boolean {
  const ip = bareAddress(address);
  if (isIPv4(ip)) return !NON_PUBLIC_V4.check(ip, 'ipv4');
  const bytes = ipv6Bytes(ip);
  if (bytes === undefined) return false;
  if (isMappedIpv4(bytes) || isWellKnownNat64(bytes)) {
    return !NON_PUBLIC_V4.check(bytes.slice(12).join('.'), 'ipv4');
  }
  return GLOBAL_V6.check(ip, 'ipv6') && !NON_PUBLIC_V6.check(ip, 'ipv6');
}

/**
 * Every IPv4 address an IPv6 address may stand for. A local-use NAT64
 * translator may put it in the last four bytes or around byte 8 (RFC 6052).
 */
function possibleIpv4(bytes: readonly number[]): readonly string[] {
  if (isLocalNat64(bytes)) {
    return [bytes.slice(12).join('.'), [...bytes.slice(6, 8), ...bytes.slice(9, 11)].join('.')];
  }
  const carried = carriedIpv4(bytes);
  return carried === undefined ? [] : [carried];
}

const METADATA_V6: ReadonlySet<string> = new Set(
  CLOUD_METADATA_IPV6_ADDRESSES.map((address) => ipv6Bytes(address)?.join('.') ?? address),
);

/** A cloud metadata address in any spelling, an IPv6 form that carries one included. */
export function isCloudMetadataAddress(address: string): boolean {
  const ip = bareAddress(address);
  if (isIPv4(ip)) return CLOUD_METADATA_IPV4_ADDRESSES.includes(ip);
  const bytes = ipv6Bytes(ip);
  if (bytes === undefined) return false;
  if (METADATA_V6.has(bytes.join('.'))) return true;
  return possibleIpv4(bytes).some((carried) => CLOUD_METADATA_IPV4_ADDRESSES.includes(carried));
}

/** A host name the way DNS reads it: lower case, without brackets or trailing root dots. */
function dnsName(hostname: string): string {
  return unbracketHost(trimTrailing(hostname.toLowerCase(), '.'));
}

/** Whether a host (name or address) is a cloud metadata endpoint, in any spelling. */
export function isCloudMetadataHost(hostname: string): boolean {
  const host = dnsName(hostname);
  return CLOUD_METADATA_HOSTNAMES.includes(host) || isCloudMetadataAddress(host);
}

/**
 * Whether a host name (not an address) can only mean something inside a network:
 * loopback, an internal suffix, or a single label such as a container name.
 */
export function isInternalHostname(hostname: string): boolean {
  const host = dnsName(hostname);
  return (
    LOOPBACK_HOSTNAMES.includes(host) ||
    !host.includes('.') ||
    INTERNAL_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

/**
 * Whether a URL's host is a public destination on its text alone. Pass the host a
 * WHATWG URL parsed: it has already folded decimal, hex and octal IPv4.
 */
export function isPublicUrlHost(hostname: string): boolean {
  const host = dnsName(hostname);
  if (host === '' || isCloudMetadataHost(host)) return false;
  return isIP(bareAddress(host)) === 0 ? !isInternalHostname(host) : isPublicIpAddress(host);
}
