import { HttpTransportError } from './http-tool-failure';
import { HTTP_RESPONSE_MAX_BYTES } from './http-tool.constants';
import {
  decodedBody,
  holdToApprovedPeer,
  isApprovedPeer,
  loadTransport,
  pinnedLookup,
} from './pinned-connection';
import { PINNED_POOL_KEY } from './pinned-connection.constants';

import type { HttpHopRequest, HttpHopResponse, HttpHopSender } from './http-tool.types';
import type { RequestOptions } from 'node:https';

function requestOptions(request: HttpHopRequest): RequestOptions {
  const { url, address } = request.target;
  const headers: Record<string, string> = {
    accept: 'application/json, text/plain, */*',
    'accept-encoding': 'identity',
    'user-agent': 'clawai-coding-agent',
    ...request.headers,
    // Never left in a pool for a request that was not judged.
    connection: 'close',
  };
  if (request.body !== undefined)
    headers['content-length'] = String(Buffer.byteLength(request.body));
  return {
    method: request.method,
    hostname: url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname,
    port: url.port === '' ? undefined : Number(url.port),
    path: `${url.pathname}${url.search}`,
    headers,
    lookup: pinnedLookup([address]),
    signal: request.signal,
    // Under the editor's `http.proxySupport: on` this keeps the request direct.
    // Under `override` and `fallback` the editor replaces it and applies its proxy.
    agent: false,
    ...(url.protocol === 'https:' ? { sessionIdContext: PINNED_POOL_KEY } : {}),
  };
}

/**
 * Sends one hop to the address already approved for it.
 *
 * The connection goes to that address through a fixed lookup, so a second DNS
 * answer never gets a say. The peer is compared with it before the first byte is
 * written, and again when the answer arrives. When the editor's proxy carries
 * the request it announces that first: the peer is then the proxy, which
 * resolves the name itself, so nothing is pinned or compared. The caller's
 * checks of the host and of this machine's answers have already run.
 *
 * TLS verification stays on (the platform's CA store, plus
 * NODE_EXTRA_CA_CERTS and `--use-system-ca` when the process has them). The
 * body is read only up to the cap; past it the connection is closed.
 */
export const sendHop: HttpHopSender = async (request) => {
  const transport = await loadTransport(request.target.url.protocol);
  return new Promise<HttpHopResponse>((resolve, reject) => {
    let settled = false;
    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      action();
    };
    const approved = [request.target.address.address];
    const outgoing = transport.request(requestOptions(request), (response) => {
      const peer = response.socket.remoteAddress;
      if (!proxied() && !isApprovedPeer(peer, approved)) {
        response.destroy();
        finish(() => {
          reject(
            new HttpTransportError('CONNECTION_FAILED', 'The peer is not the approved address.'),
          );
        });
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      const source = decodedBody(response);
      const done = (cut: boolean): void => {
        finish(() => {
          resolve({
            status: response.statusCode ?? 0,
            statusText: response.statusMessage ?? '',
            headers: response.headers,
            body: Buffer.concat(chunks).subarray(0, HTTP_RESPONSE_MAX_BYTES),
            cut,
          });
        });
        if (cut) outgoing.destroy();
      };
      source.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        total += chunk.length;
        if (total >= HTTP_RESPONSE_MAX_BYTES) done(true);
      });
      source.on('end', () => {
        done(false);
      });
      source.on('error', (error: Error) => {
        finish(() => {
          reject(error);
        });
      });
      response.on('error', (error: Error) => {
        finish(() => {
          reject(error);
        });
      });
    });
    const proxied = holdToApprovedPeer(outgoing, approved);
    outgoing.on('error', (error: Error) => {
      finish(() => {
        reject(error);
      });
    });
    outgoing.end(request.body);
  });
};
