import { inflateSync } from 'node:zlib';

export interface Pixels {
  readonly width: number;
  readonly height: number;
  /** RGB bytes, three per pixel, row by row. */
  readonly data: Uint8Array;
}

const SIGNATURE = '89504e470d0a1a0a';

interface Chunks {
  readonly width: number;
  readonly height: number;
  readonly channels: number;
  readonly compressed: Buffer;
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const distances = [
    Math.abs(estimate - left),
    Math.abs(estimate - up),
    Math.abs(estimate - upLeft),
  ];
  const best = Math.min(...distances);
  if (distances[0] === best) return left;
  return distances[1] === best ? up : upLeft;
}

function readChunks(buffer: Buffer): Chunks {
  if (buffer.subarray(0, 8).toString('hex') !== SIGNATURE) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let channels = 3;
  const parts: Buffer[] = [];
  for (let at = 8; at < buffer.length;) {
    const length = buffer.readUInt32BE(at);
    const kind = buffer.toString('ascii', at + 4, at + 8);
    const body = buffer.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[12] !== 0) throw new Error('unsupported PNG');
      channels = body[9] === 6 ? 4 : 3;
    } else if (kind === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  return { width, height, channels, compressed: Buffer.concat(parts) };
}

function sample(rows: Uint8Array, stride: number, x: number, y: number): number {
  return x < 0 || y < 0 ? 0 : (rows[y * stride + x] ?? 0);
}

/** Undoes the per-row filters of a PNG into plain rows of samples. */
function unfilter(raw: Uint8Array, stride: number, height: number, channels: number): Uint8Array {
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = sample(rows, stride, x - channels, y);
      const up = sample(rows, stride, x, y - 1);
      const upLeft = sample(rows, stride, x - channels, y - 1);
      const add = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter] ?? 0;
      rows[y * stride + x] = (value + add) & 255;
    }
  }
  return rows;
}

/** Reads an 8-bit RGB or RGBA PNG without interlacing: what the desktop driver sends. */
export function decodePng(bytes: Uint8Array): Pixels {
  const { width, height, channels, compressed } = readChunks(Buffer.from(bytes));
  const rows = unfilter(inflateSync(compressed), width * channels, height, channels);
  const data = new Uint8Array(width * height * 3);
  for (let index = 0; index < width * height; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      data[index * 3 + channel] = rows[index * channels + channel] ?? 0;
    }
  }
  return { width, height, data };
}

/** How many pixels in the box are not pure black. */
export function litPixels(
  pixels: Pixels,
  box: { x: number; y: number; w: number; h: number },
): number {
  let lit = 0;
  for (let y = Math.max(0, box.y); y < Math.min(pixels.height, box.y + box.h); y += 1) {
    for (let x = Math.max(0, box.x); x < Math.min(pixels.width, box.x + box.w); x += 1) {
      const at = (y * pixels.width + x) * 3;
      if (pixels.data[at] !== 0 || pixels.data[at + 1] !== 0 || pixels.data[at + 2] !== 0) lit += 1;
    }
  }
  return lit;
}
