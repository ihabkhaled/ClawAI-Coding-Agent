import { Readable } from 'node:stream';

import { canonicalIp } from './http-address';
import {
  envProxyAgent,
  envProxyRoute,
  proxyFailure,
  runtimeProxyEnvironment,
} from './node-env-proxy';
import {
  decodedBody,
  holdToApprovedPeer,
  isApprovedPeer,
  loadTransport,
  pinnedLookup,
  resolvedAddresses,
} from './pinned-connection';
import {
  PINNED_NULL_BODY_STATUSES,
  PINNED_POOL_KEY,
  PINNED_REDIRECT_STATUSES,
  PINNED_WRONG_PEER_MESSAGE,
} from './pinned-connection.constants';

import type { EnvProxyAgent } from './node-env-proxy.types';
import type { ConnectionPin, PinnedFetch } from './pinned-connection.types';
import type { Agent, ClientRequest, IncomingMessage } from 'node:http';
import type { RequestOptions } from 'node:https';

function bodyOf(init: RequestInit): string | Uint8Array | undefined {
  const { body } = init;
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string' || body instanceof Uint8Array) return body;
  throw new TypeError('A pinned request takes a text or byte body');
}

function requestOptions(
  url: URL,
  init: RequestInit,
  pin: ConnectionPin,
  body: string | Uint8Array | undefined,
  agent: Agent | false | undefined,
): RequestOptions {
  const headers: Record<string, string> = {
    accept: '*/*',
    'accept-encoding': 'identity',
    'user-agent': 'clawai-coding-agent',
    ...Object.fromEntries(new Headers(init.headers)),
    // Never left in a pool for a request that was not judged.
    connection: 'close',
  };
  if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body));
  return {
    method: init.method ?? 'GET',
    protocol: url.protocol,
    hostname: url.hostname.replace(/^\[|\]$/gu, ''),
    port: url.port === '' ? undefined : Number(url.port),
    path: `${url.pathname}${url.search}`,
    headers,
    lookup: pinnedLookup(resolvedAddresses(pin.addresses)),
    // Usually no `agent`: the editor's proxy support replaces it, and `agent:
    // false` switches the proxy off under `http.proxySupport: on`. One is set
    // only while Node's own environment proxy is on, see `routeOf`.
    ...(agent === undefined ? {} : { agent }),
    ...(url.protocol === 'https:' ? { sessionIdContext: PINNED_POOL_KEY } : {}),
    ...(init.signal ? { signal: init.signal } : {}),
  };
}

function headersOf(response: IncomingMessage): Headers {
  const headers = new Headers();
  const raw = response.rawHeaders;
  for (let index = 0; index + 1 < raw.length; index += 2) {
    headers.append(raw[index] ?? '', raw[index + 1] ?? '');
  }
  return headers;
}

/** A node response as a `Response`, its body still streaming. */
function toResponse(
  response: IncomingMessage,
  request: ClientRequest,
  init: RequestInit,
): Response {
  const status = response.statusCode ?? 0;
  const redirected = PINNED_REDIRECT_STATUSES.has(status);
  if (redirected && init.redirect !== 'manual') {
    throw new TypeError('The server redirected, and a pinned request follows no redirect');
  }
  const headers = headersOf(response);
  if (PINNED_NULL_BODY_STATUSES.has(status) || init.method === 'HEAD') {
    response.resume();
    return new Response(null, { status, headers });
  }
  const source = decodedBody(response);
  // `pipe` does not pass an error on, and a cut connection must not read as the end.
  response.on('error', (error: Error) => source.destroy(error));
  source.once('close', () => request.destroy());
  return new Response(Readable.toWeb(source) as unknown as ReadableStream<Uint8Array>, {
    status,
    headers,
  });
}

/**
 * While Node's environment proxy is on, its global agent must not choose: the
 * request gets the proxy's own agent, or `false`, which is an agent with none.
 */
function routeOf(
  url: URL,
  transport: Awaited<ReturnType<typeof loadTransport>>,
): { readonly agent: Agent | false | undefined; readonly proxy: EnvProxyAgent | undefined } {
  const environment = runtimeProxyEnvironment(transport);
  const chosen = envProxyRoute(url, environment);
  const proxy = chosen === undefined ? undefined : envProxyAgent(transport, url.protocol, chosen);
  const direct = environment === undefined ? undefined : false;
  return { agent: proxy?.agent ?? direct, proxy };
}

async function send(url: URL, init: RequestInit, pin: ConnectionPin): Promise<Response> {
  const body = bodyOf(init);
  const transport = await loadTransport(url.protocol);
  init.signal?.throwIfAborted();
  const { agent, proxy } = routeOf(url, transport);
  const options = requestOptions(url, init, pin, body, agent);
  // A literal address is dialled without any lookup, so it is held to the pin here.
  const literal = canonicalIp(url.hostname);
  if (literal !== undefined && !isApprovedPeer(literal, pin.addresses)) {
    throw new Error(PINNED_WRONG_PEER_MESSAGE);
  }
  return new Promise<Response>((resolve, reject) => {
    const request = transport.request(options, (response) => {
      try {
        if (!proxied() && !isApprovedPeer(response.socket.remoteAddress, pin.addresses)) {
          throw new Error(PINNED_WRONG_PEER_MESSAGE);
        }
        resolve(toResponse(response, request, init));
      } catch (error: unknown) {
        response.destroy();
        reject(error instanceof Error ? error : new Error('The response could not be read'));
      }
    });
    const proxied = holdToApprovedPeer(request, pin.addresses, proxy?.carries);
    const failed = (error: Error): void => {
      const reason: unknown = init.signal?.aborted === true ? init.signal.reason : undefined;
      const told = proxy === undefined ? error : proxyFailure(error);
      reject(reason instanceof Error ? reason : told);
    };
    request.on('error', failed);
    if (proxy !== undefined) stopTunnelOnAbort(request, proxy, init.signal, failed);
    request.end(body);
  });
}

/**
 * A request has no socket until the proxy answers `CONNECT`, and until then an
 * abort raises nothing: a silent proxy would hold the caller for ever.
 */
function stopTunnelOnAbort(
  request: ClientRequest,
  proxy: EnvProxyAgent,
  signal: AbortSignal | null | undefined,
  failed: (error: Error) => void,
): void {
  if (!signal) return;
  const stop = (): void => {
    proxy.destroy();
    failed(new Error('The request was aborted'));
  };
  signal.addEventListener('abort', stop, { once: true });
  // A caller may use one signal for many requests.
  request.once('close', () => {
    signal.removeEventListener('abort', stop);
  });
}

/**
 * `fetch` that connects only to the pinned addresses.
 *
 * The URL keeps the host name, so TLS verifies the certificate against that
 * name and the `Host` header is unchanged; only where the socket goes is fixed.
 * No redirect is followed: `manual` returns it for the caller to judge and pin
 * again, anything else is an error. Built on node:http so the editor's proxy
 * settings still apply, and so does Node's environment proxy when it is on
 * (`node-env-proxy.ts`); behind a proxy the proxy resolves the name. A pinned
 * request is never given to the platform's `fetch`.
 *
 * It carries plain http as well as https, so each caller decides which it may
 * send. Nothing is downloaded over plain http:
 * - plugin and catalog downloads pass only an https address they parsed, on
 *   every hop (`downloadBytes`);
 * - MCP and MCP OAuth allow plain http on loopback only (`isAdmissibleMcpUrl`,
 *   and `approveConfiguredMcpUrl` for the judged addresses);
 * - the dev-server readiness probe may use http to an origin the browser's rule
 *   allows. It sends a GET with no credentials, cancels the body and keeps the
 *   status.
 */
export const pinnedFetch: PinnedFetch = (input, init, pin) =>
  pin === undefined ? fetch(input, init) : send(new URL(input), init, pin);
