import { createHash } from 'node:crypto';

/**
 * A short, stable name for a storage slot, from public identity fields only (a
 * URL, an origin, an issuer, an endpoint). Nothing hashed here is confidential:
 * the digest only tells two slots apart. A missing part counts as `null`.
 */
export function slotDigest(parts: readonly (string | undefined)[], length: number): string {
  const label = JSON.stringify(parts);
  return createHash('sha256').update(label).digest('hex').slice(0, length);
}
