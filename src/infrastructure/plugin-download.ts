import { PluginFailure } from '../core/plugin-failure';
import { MAX_PLUGIN_BYTES } from '../core/plugin-manifest.constants';
import { pinnedFetch } from '../sdk/pinned-fetch';

import { approvePublicUrl } from './plugin-network-guard';

import type { PinnedFetch } from '../sdk/pinned-connection.types';
import type { PluginNetworkOptions } from './plugin-network-guard.types';

/** How long one catalog or archive download may take. */
const DOWNLOAD_TIMEOUT_MS = 30_000;

/** Redirect hops followed by hand, each one checked before it is requested. */
const MAX_REDIRECTS = 5;

/**
 * Bytes from an https URL, bounded in size and time.
 *
 * The size is checked against the header and again against what arrived,
 * because a header is the server's claim and the body is the fact.
 */
export async function downloadBytes(
  url: string,
  request: PinnedFetch = pinnedFetch,
  network: PluginNetworkOptions = {},
): Promise<Uint8Array> {
  const response = await fetchChecked(url, request, network);
  // A runtime that followed a redirect on its own must still have ended on https.
  if (response.url !== '' && !response.url.startsWith('https://')) {
    throw new PluginFailure('invalid-source', response.url);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new PluginFailure('unreachable', `${url} (${String(response.status)})`);
  }
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_PLUGIN_BYTES) throw new PluginFailure('too-large');
  return readBounded(response);
}

/**
 * Follows redirects by hand so every hop is held to the same rules as the
 * first: https (a plain-http hop would let the bytes be swapped in transit),
 * no credentials, and, unless the user opted in, a public address that the
 * hop's connection is then pinned to.
 *
 * `request` is the shared pinned transport, which also carries plain http for
 * other callers. No download uses that: what it is given here is only ever what
 * `httpsAddress` returned. `url` stays the text as written, for messages.
 */
async function fetchChecked(
  first: string,
  request: PinnedFetch,
  network: PluginNetworkOptions,
): Promise<Response> {
  let url = first;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const address = httpsAddress(url);
    if (address === undefined) {
      throw new PluginFailure('invalid-source', hop === 0 ? 'not a plain https URL' : url);
    }
    const pin = await approvePublicUrl(address, network);
    let response: Response;
    try {
      const init: RequestInit = {
        redirect: 'manual',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      };
      response = await request(address, init, pin);
    } catch {
      throw new PluginFailure('unreachable', url);
    }
    const redirected = response.status >= 300 && response.status < 400;
    const location = redirected ? response.headers.get('location') : null;
    if (location === null) return response;
    await response.body?.cancel();
    url = URL.canParse(location, address) ? new URL(location, address).href : location;
  }
  throw new PluginFailure('unreachable', 'too many redirects');
}

/**
 * The only form an address is downloaded from: written as https, parsed, still
 * https, and rebuilt from that parse. Undefined for anything else, whatever
 * `allowPrivatePluginSources` says. A user name or password in a URL ends up in
 * logs, settings sync and referrers, so one is refused too.
 */
function httpsAddress(candidate: string): string | undefined {
  if (!candidate.startsWith('https://') || !URL.canParse(candidate)) return undefined;
  const parsed = new URL(candidate);
  const plain = parsed.protocol === 'https:' && parsed.username === '' && parsed.password === '';
  return plain ? parsed.href : undefined;
}

/**
 * The body, read chunk by chunk and abandoned at the ceiling. `arrayBuffer()`
 * would buffer whatever a server keeps sending until the timeout.
 */
async function readBounded(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PLUGIN_BYTES) {
      await reader.cancel();
      throw new PluginFailure('too-large');
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
