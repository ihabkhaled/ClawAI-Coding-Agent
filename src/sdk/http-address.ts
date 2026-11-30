import { isIP } from 'node:net';

import {
  carriedIpv4,
  ipv6Bytes,
  isCloudMetadataAddress,
  isMappedIpv4,
  isPublicIpAddress,
  unbracketHost,
} from '../core/network-address';

/** Where an address sits: public, inside this machine or network, or never allowed. */
export type HttpAddressClass = 'public' | 'loopback' | 'private' | 'blocked';

function groupsOf(bytes: readonly number[]): string {
  return Array.from({ length: bytes.length / 2 }, (_, index) =>
    ((bytes[index * 2] ?? 0) * 256 + (bytes[index * 2 + 1] ?? 0)).toString(16),
  ).join(':');
}

/**
 * One spelling per address: dotted for IPv4 (an IPv4-mapped IPv6 address
 * included, so `::ffff:7f00:1` cannot slip past a check on 127.0.0.1), eight
 * hex groups for IPv6. `undefined` when the text is not an address.
 */
export function canonicalIp(raw: string): string | undefined {
  const text = unbracketHost(raw);
  const version = isIP(text);
  if (version === 4) return text;
  if (version !== 6) return undefined;
  const bytes = ipv6Bytes(text);
  if (bytes === undefined) return undefined;
  return isMappedIpv4(bytes) ? bytes.slice(12).join('.') : groupsOf(bytes);
}

/** Unspecified, multicast, reserved and link-local are never opened by any rule. */
function classifyV4(text: string): HttpAddressClass {
  const [a = 0, b = 0] = text.split('.').map(Number);
  if (a === 0 || a >= 224 || (a === 169 && b === 254)) return 'blocked';
  if (a === 127) return 'loopback';
  return isPublicIpAddress(text) ? 'public' : 'private';
}

/**
 * The class of the IPv4 address an IPv6 form carries, when that class is not
 * public: such a form is never safer than what it carries. A public one says
 * nothing, as most of these forms are not public destinations themselves.
 */
function carriedClass(canonical: string): HttpAddressClass | undefined {
  const carried = carriedIpv4(ipv6Bytes(canonical) ?? []);
  const inside = carried === undefined ? undefined : classifyV4(carried);
  return inside === 'public' ? undefined : inside;
}

function classifyV6(canonical: string): HttpAddressClass {
  if (canonical === '0:0:0:0:0:0:0:0') return 'blocked';
  if (canonical === '0:0:0:0:0:0:0:1') return 'loopback';
  const first = Number.parseInt(canonical.split(':')[0] ?? '0', 16);
  if (first >= 0xff00 || (first >= 0xfe80 && first <= 0xfebf)) return 'blocked';
  return carriedClass(canonical) ?? (isPublicIpAddress(canonical) ? 'public' : 'private');
}

/**
 * The class of an address. Link-local, multicast, unspecified and the cloud
 * metadata addresses are `blocked`: no allow rule opens them. Every other
 * address that is not public (see `network-address.constants.ts`) is `private`.
 */
export function classifyAddress(raw: string): HttpAddressClass {
  const canonical = canonicalIp(raw);
  if (canonical === undefined || isCloudMetadataAddress(canonical)) return 'blocked';
  return isIP(canonical) === 4 ? classifyV4(canonical) : classifyV6(canonical);
}
