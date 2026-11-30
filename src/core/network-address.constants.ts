/**
 * The one table of addresses and names that are never a public destination, for
 * every server-side request forgery guard in the extension. A copy of the
 * ClawAI monorepo's table (this repository builds alone, so it cannot import
 * it): a range added in one belongs in the other.
 */

/** IPv4 ranges that are never a public destination: [network, prefix]. */
export const NON_PUBLIC_IPV4_SUBNETS: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8], // this network, unspecified
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // shared address space (CGNAT)
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

/**
 * The only IPv6 space a public host can sit in. Everything outside it is refused
 * without being listed: unspecified, loopback, IPv4-compatible (::/96),
 * local-use NAT64 (64:ff9b:1::/48), discard (100::/64), SRv6 SIDs, unique local
 * (fc00::/7), link local (fe80::/10), site local (fec0::/10), multicast and all
 * unassigned space. Only the two forms that merely wrap an IPv4 address (mapped
 * and NAT64 64:ff9b::/96) are judged by that address instead.
 */
export const GLOBAL_UNICAST_IPV6_SUBNET: readonly [string, number] = ['2000::', 3];

/** Ranges inside global unicast that are not a public host. */
export const NON_PUBLIC_IPV6_SUBNETS: readonly (readonly [string, number])[] = [
  ['2001::', 23], // IETF protocol assignments: Teredo, benchmarking
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4: carries any IPv4 address, a private one included
  ['3fff::', 20], // documentation
];

export const IPV6_ADDRESS_GROUPS = 8;

/**
 * Cloud instance and workload credential endpoints. They hand credentials to
 * anything that can send a GET, so no allow rule opens them.
 */
export const CLOUD_METADATA_IPV4_ADDRESSES: readonly string[] = [
  '169.254.169.254', // AWS, Azure, Google Cloud, OpenStack, DigitalOcean
  '169.254.170.2', // AWS container credentials
  '169.254.170.23', // AWS EKS pod identity
  '100.100.100.200', // Alibaba Cloud
  '192.0.0.192', // Oracle Cloud
];

export const CLOUD_METADATA_IPV6_ADDRESSES: readonly string[] = [
  'fd00:ec2::254', // AWS instance metadata
  'fd00:ec2::23', // AWS EKS pod identity
  'fd20:ce::254', // Google Cloud
];

export const CLOUD_METADATA_HOSTNAMES: readonly string[] = [
  'metadata.google.internal',
  'metadata.goog',
];

/** Names that always mean this machine. */
export const LOOPBACK_HOSTNAMES: readonly string[] = [
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
];

/** Name suffixes that only ever name something inside a network. */
export const INTERNAL_HOSTNAME_SUFFIXES: readonly string[] = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.intranet',
  '.lan',
  '.home.arpa',
];
