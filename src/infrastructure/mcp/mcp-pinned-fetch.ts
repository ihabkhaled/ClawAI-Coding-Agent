import { systemBrowserResolver } from '../../sdk/browser-egress-policy';
import { pinnedFetch } from '../../sdk/pinned-fetch';

import { approveConfiguredMcpUrl } from './mcp-oauth-endpoint-guard';

import type { BrowserResolver } from '../../sdk/browser-egress.types';
import type { McpFetch } from './mcp-transport.types';

/**
 * The network an MCP HTTP server is reached over: the name is resolved and every
 * answer judged before each request, and the request connects to those answers
 * only. No redirect is followed.
 */
export function guardedMcpFetch(lookup: BrowserResolver = systemBrowserResolver): McpFetch {
  return async (input, init) => {
    const { pin } = await approveConfiguredMcpUrl(input, lookup);
    return pinnedFetch(input, init, pin);
  };
}
