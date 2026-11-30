/**
 * The route of a pinned request under plain Node's environment proxy
 * (`NODE_USE_ENV_PROXY=1` or `--use-env-proxy`).
 *
 * Nothing here predicts what the runtime would do. Node reads `NO_PROXY` one way
 * in `fetch` and another in `node:http`, and both change between versions, so a
 * copy that says "the proxy has it" while the runtime connects directly would
 * leave the request unpinned. Instead the route is decided once and carried out:
 *
 * - through the proxy, by an agent that holds that proxy and no bypass list;
 * - otherwise directly, pinned, by an agent that holds no proxy.
 *
 * Either way the request keeps its pinned lookup, which Node never applies to
 * the connection to the proxy. A wrong decision here changes which of the two
 * is used; it cannot unpin a direct connection. The list is read widely: a
 * match under any Node reading, and any doubt, means direct.
 */
import { isIPv4 } from 'node:net';

import { trimTrailing } from '../core/trim-characters';

import { canonicalIp, classifyAddress } from './http-address';

import type { EnvProxyAgent, EnvProxyVariables } from './node-env-proxy.types';
import type http from 'node:http';
import type https from 'node:https';
import type { Duplex } from 'node:stream';

/**
 * What the runtime gave its own agent: the answer to "is the environment proxy
 * on?". It covers the variable, the flag, `NODE_OPTIONS`, `--no-use-env-proxy`
 * and Node versions that cannot proxy `node:http` at all.
 */
export function runtimeProxyEnvironment(
  transport: typeof http | typeof https,
): EnvProxyVariables | undefined {
  const agent = transport.globalAgent as unknown as {
    readonly options?: { readonly proxyEnv?: unknown };
  };
  const value = agent.options?.proxyEnv;
  return typeof value === 'object' && value !== null ? (value as EnvProxyVariables) : undefined;
}

/** The proxy for this protocol, when every reading of the variables names it. */
function agreedProxy(environment: EnvProxyVariables, protocol: string): string | undefined {
  const name = protocol === 'https:' ? 'https_proxy' : 'http_proxy';
  const lower = environment[name];
  const upper = environment[name.toUpperCase()];
  // `node:http` skips an empty lower-case value; `fetch` takes it. Neither
  // `node:http` nor this falls back to HTTP_PROXY for https, as `fetch` does.
  const value = lower === undefined || lower === '' ? upper : lower;
  if (value === undefined || value !== (lower ?? upper)) return undefined;
  const usable = /^https?:\/\//u.test(value) && !/[\r\n]/u.test(value) && URL.canParse(value);
  return usable ? value : undefined;
}

/** A host as it is compared: no brackets, no trailing dots, lower case. */
function bare(host: string): string {
  return trimTrailing(host.replace(/^\[|\]$/gu, '').toLowerCase(), '.');
}

function isLoopbackHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  return canonicalIp(host) !== undefined && classifyAddress(host) === 'loopback';
}

const ipv4Number = (address: string): number =>
  address.split('.').reduce((total, part) => total * 256 + Number(part), 0);

/** `10.0.0.1-10.0.0.9`, which `node:http` reads and `fetch` does not. */
function inRange(entry: string, host: string): boolean {
  const [from = '', to = ''] = entry.split('-').map((part) => part.trim());
  if (!isIPv4(host) || !isIPv4(from) || !isIPv4(to)) return false;
  const value = ipv4Number(host);
  return value >= ipv4Number(from) && value <= ipv4Number(to);
}

/** `host`, `host:port`, `[ipv6]`, `[ipv6]:port` or a bare IPv6 address. */
function hostAndPort(entry: string): { readonly name: string; readonly port?: number } {
  const bracketed = entry.startsWith('[') ? entry.indexOf(']') : -1;
  const colon = bracketed === -1 ? entry.indexOf(':') : entry.indexOf(':', bracketed);
  const several = bracketed === -1 && colon !== entry.lastIndexOf(':');
  const digits = colon === -1 || several ? '' : entry.slice(colon + 1);
  const name = /^\d+$/u.test(digits) ? entry.slice(0, colon) : entry;
  return { name, ...(name === entry ? {} : { port: Number(digits) }) };
}

function entryBypasses(entry: string, host: string, port: number): boolean {
  // `node:http` compares the whole `host:port` text, a bare IPv6 address too.
  if (entry === '*' || entry === `${host}:${String(port)}`) return true;
  const parsed = hostAndPort(entry);
  if (parsed.port !== undefined && parsed.port !== port) return false;
  // `*.name` and `.name` are read as the name and everything under it.
  const name = bare(parsed.name.replace(/^\*?\./u, ''));
  if (name === '') return false;
  if (host === name || host.endsWith(`.${name}`)) return true;
  const address = canonicalIp(host);
  return address !== undefined && canonicalIp(name) === address;
}

/** Whether any reading of a `NO_PROXY` list bypasses the proxy for this host. */
export function noProxyListBypasses(list: string, host: string, port: number): boolean {
  return list.split(',').some((item) => {
    const text = item.trim().toLowerCase();
    // `fetch` also splits at white space; `node:http` splits at commas only.
    return inRange(text, host) || text.split(/\s+/u).some((one) => entryBypasses(one, host, port));
  });
}

/**
 * The proxy this request is sent through, or undefined to connect directly and
 * pinned. `environment` is what `runtimeProxyEnvironment` returned.
 */
export function envProxyRoute(
  url: URL,
  environment: EnvProxyVariables | undefined,
): string | undefined {
  if (environment === undefined) return undefined;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  const host = bare(url.hostname);
  // This machine is not behind a proxy, and a token sent to it must not leave.
  if (isLoopbackHost(host)) return undefined;
  const port = url.port === '' ? (url.protocol === 'https:' ? 443 : 80) : Number(url.port);
  // Both spellings: where they differ, `fetch` and `node:http` read different ones.
  const bypassed = [environment.no_proxy, environment.NO_PROXY].some(
    (list) => list !== undefined && noProxyListBypasses(list, host, port),
  );
  return bypassed ? undefined : agreedProxy(environment, url.protocol);
}

/**
 * What a failed request through the proxy may say. Node's tunnel error names the
 * proxy by its URL, and 22.21.0 and 24.5.0 leave the password in it.
 */
export function proxyFailure(error: Error): Error {
  const { code, statusCode } = error as { readonly code?: unknown; readonly statusCode?: unknown };
  if (code !== 'ERR_PROXY_TUNNEL') return error;
  const status = Number.isInteger(statusCode) ? ` (HTTP ${String(statusCode)})` : '';
  return Object.assign(new Error(`The proxy did not open a tunnel${status}`), { code });
}

/**
 * Node's own proxy support, given one proxy and no bypass list, so it has
 * nothing left to decide. For one request; it keeps no connection.
 */
export function envProxyAgent(
  transport: typeof http | typeof https,
  protocol: string,
  proxy: string,
): EnvProxyAgent {
  const proxyEnv = protocol === 'https:' ? { HTTPS_PROXY: proxy } : { HTTP_PROXY: proxy };
  const agent = new transport.Agent({ proxyEnv });
  const connect = agent.createConnection.bind(agent);
  let socket: Duplex | null | undefined;
  let used = false;
  agent.createConnection = (options, callback) => {
    used = true;
    socket = connect(options, callback);
    return socket;
  };
  return {
    agent,
    carries: () => used,
    destroy: () => {
      socket?.destroy();
    },
  };
}
