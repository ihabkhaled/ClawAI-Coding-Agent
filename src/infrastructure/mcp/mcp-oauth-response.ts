import { parseJsonSafely } from '../../core/mcp/json-rpc';
import { MCP_OAUTH_MAX_RESPONSE_BYTES } from '../../core/mcp/mcp-oauth.constants';

/** The longest one OAuth request may take, the browser sign-in excepted. */
const EXCHANGE_TIMEOUT_MS = 30_000;

export function oauthDeadline(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(EXCHANGE_TIMEOUT_MS);
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
}

/**
 * The JSON of an OAuth answer, read up to a bound. `undefined` when it is not
 * JSON; an answer over the bound is an error, never a cut document.
 */
export async function readOAuthJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (reader === undefined) return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MCP_OAUTH_MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('MCP authorization server sent an answer larger than the bound');
    }
    chunks.push(value);
  }
  return parseJsonSafely(new TextDecoder().decode(Buffer.concat(chunks)));
}
