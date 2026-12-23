import type { McpAuthChallenge } from '../../core/mcp/mcp-oauth.types';
import type { PinnedFetch } from '../../sdk/pinned-connection.types';

export interface McpStdioLaunch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string | undefined;
  /** Hides the user's token in the server's stderr before any of it is kept. */
  readonly mask?: ((text: string) => string) | undefined;
}

/**
 * Supplies and renews the bearer token for one HTTP server. `renew` is called
 * once after a 401: it refreshes, or runs the authorization flow, or answers
 * `undefined` when the server has no OAuth configuration.
 *
 * `stepUp` is called once after a 403 that names missing scopes. It answers a
 * new token only when the user agreed to grant them.
 */
export interface McpTokenProvider {
  current(signal?: AbortSignal): Promise<string | undefined>;
  renew(signal?: AbortSignal, challenge?: McpAuthChallenge): Promise<string | undefined>;
  stepUp?(challenge: McpAuthChallenge, signal?: AbortSignal): Promise<string | undefined>;
}

/** The network under MCP: `fetch`, told which addresses a request may connect to. */
export type McpFetch = PinnedFetch;

export interface McpHttpEndpoint {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  /** Set when `headers` carry a saved token: a 401 is then final, with nothing to renew. */
  readonly savedToken?: { readonly server: string } | undefined;
}
