import { createHash } from 'node:crypto';

import { DESKTOP_RULES } from './desktop-screen.constants';
import { imageDimensions, stripImageMetadata } from './image-metadata';

import type { DriverScreenshot } from './desktop-screen.schema';

/**
 * The picture the driver sent, or undefined when it is not exactly what it says it is:
 * canonical base64, the stated hash, a PNG, the stated size and inside the byte limit.
 * Metadata is dropped before anything else sees the bytes.
 */
export function verifiedScreenshot(
  reply: DriverScreenshot,
  maxEdge: number,
): Uint8Array | undefined {
  const bytes = Buffer.from(reply.png, 'base64');
  if (bytes.toString('base64') !== reply.png) return undefined;
  if (bytes.byteLength > DESKTOP_RULES.maximumImageBytes) return undefined;
  if (createHash('sha256').update(bytes).digest('hex') !== reply.sha256) return undefined;
  const size = imageDimensions(bytes, 'image/png');
  if (size?.width !== reply.width || size.height !== reply.height) return undefined;
  if (Math.max(size.width, size.height) > maxEdge) return undefined;
  return stripImageMetadata(bytes, 'image/png');
}
