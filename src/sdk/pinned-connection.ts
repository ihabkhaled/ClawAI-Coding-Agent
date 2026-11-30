import { isIP, type LookupFunction } from 'node:net';
import zlib from 'node:zlib';

import { canonicalIp } from './http-address';
import { PINNED_WRONG_PEER_MESSAGE } from './pinned-connection.constants';

import type { HttpResolvedAddress } from './http-tool.types';
import type http from 'node:http';
import type { ClientRequest, IncomingMessage } from 'node:http';
import type https from 'node:https';
import type { Socket } from 'node:net';
import type { Readable } from 'node:stream';

/**
 * The one way a connection is held to the address its guard judged. The HTTP
 * tool and every pinned `fetch` share it, so a second DNS answer never gets a
 * say anywhere.
 */

/**
 * node:http and node:https load on the first request, not when the SDK is
 * imported: an ES-module import of node:http makes Node load its bundled fetch
 * client (undici), about 15 ms that every host and headless run would pay for a
 * tool most runs never call.
 */
export async function loadTransport(protocol: string): Promise<typeof http | typeof https> {
  if (protocol === 'https:') return (await import('node:https')).default;
  return (await import('node:http')).default;
}

/** Each approved text that is an address, with its family. */
export function resolvedAddresses(addresses: readonly string[]): HttpResolvedAddress[] {
  return addresses.flatMap((address) => {
    const family = isIP(address);
    return family === 4 || family === 6 ? [{ address, family }] : [];
  });
}

/** A resolver that only ever answers with the approved addresses; none means no connection. */
export function pinnedLookup(approved: readonly HttpResolvedAddress[]): LookupFunction {
  return (hostname, options, callback) => {
    const wanted =
      options.family === 4 || options.family === 6
        ? approved.filter((entry) => entry.family === options.family)
        : approved;
    const first = wanted[0];
    if (first === undefined) {
      const error = Object.assign(new Error(`No approved address for ${hostname}`), {
        code: 'ENOTFOUND',
      });
      callback(error, '');
    } else if (options.all === true) callback(null, [...wanted]);
    else callback(null, first.address, first.family);
  };
}

/** False when the peer is known and is not one of the approved addresses. */
export function isApprovedPeer(peer: string | undefined, approved: readonly string[]): boolean {
  if (peer === undefined) return true;
  const spelled = canonicalIp(peer);
  return approved.some((address) => canonicalIp(address) === spelled);
}

/**
 * Checks the peer before a byte of the request is written, and tells whether a
 * proxy carries it: the editor's, or the one `carriedByCaller` says the request
 * was deliberately sent to.
 *
 * The editor replaces the request's agent. Direct, it keeps the pinned lookup;
 * through a proxy it says so with a `proxy` event, the peer is then the proxy,
 * and the proxy resolves the name itself. The check also catches a pooled socket
 * and any patch that would drop the lookup.
 */
export function holdToApprovedPeer(
  request: ClientRequest,
  approved: readonly string[],
  carriedByCaller: () => boolean = () => false,
): () => boolean {
  let announced = false;
  request.on('proxy', (event: { readonly proxy?: unknown }) => {
    announced = typeof event.proxy === 'string' && event.proxy !== 'DIRECT';
  });
  const proxied = (): boolean => announced || carriedByCaller();
  const check = (socket: Socket): void => {
    if (!proxied() && !isApprovedPeer(socket.remoteAddress, approved)) {
      request.destroy(new Error(PINNED_WRONG_PEER_MESSAGE));
    }
  };
  request.once('socket', (socket: Socket) => {
    // Registered before the request is flushed, so it runs ahead of the first write.
    if (socket.connecting)
      socket.once('connect', () => {
        check(socket);
      });
    else check(socket);
  });
  return proxied;
}

/** The body as the server meant it. */
export function decodedBody(response: IncomingMessage): Readable {
  const encoding = (response.headers['content-encoding'] ?? '').toLowerCase();
  if (encoding === 'gzip' || encoding === 'x-gzip') return response.pipe(zlib.createGunzip());
  if (encoding === 'deflate') return response.pipe(zlib.createInflate());
  if (encoding === 'br') return response.pipe(zlib.createBrotliDecompress());
  return response;
}
