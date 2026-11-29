import { startEgressProxy } from '../sdk/browser-egress-proxy';
import { normalizedHost } from '../sdk/browser-tool-url';

import {
  BROWSER_ALLOW_HINT,
  BROWSER_GUARD_ARGS,
  BROWSER_PROXY_BYPASS,
  BROWSER_REFUSAL_PREFIX,
} from './browser-session-egress.constants';

import type {
  EditorBrowserEgress,
  EditorBrowserEgressOptions,
} from './browser-session-egress.types';

/** Each allowed origin as the egress policy spells it: `host:port`, the default port filled in. */
export function allowedHostEntries(origins: readonly string[]): string[] {
  return origins.map((origin) => {
    const url = new URL(origin);
    const port = url.port === '' ? (url.protocol === 'https:' ? '443' : '80') : url.port;
    const host = normalizedHost(url.hostname);
    return host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;
  });
}

/** The policy's sentence names a command-line flag; the editor user has a setting instead. */
function editorRefusal(reason: string): string {
  if (reason.includes('no setting can open')) return reason;
  const [what = reason] = reason.split('. The operator');
  return `${what.replace(' that the operator has not allowed', ' that is not allowed')}${BROWSER_ALLOW_HINT}`;
}

/**
 * Loads a page and says why when the guard stopped it. A refused plain-http
 * page answers with the guard's header and would otherwise look loaded; a
 * refused https page fails with a bare tunnel error.
 */
export async function navigateThroughGuard(
  failures: readonly string[],
  load: () => Promise<string | undefined>,
): Promise<void> {
  const before = failures.length;
  const refusal = (): string | undefined =>
    failures
      .slice(before)
      .filter((entry) => entry.startsWith(BROWSER_REFUSAL_PREFIX))
      .at(-1);
  let guardHeader: string | undefined;
  try {
    guardHeader = await load();
  } catch (error: unknown) {
    const why = refusal();
    throw why === undefined ? error : new Error(`Browser navigation was ${why}`);
  }
  if (guardHeader === 'refused') {
    throw new Error(`Browser navigation was ${refusal() ?? 'refused by the network guard'}`);
  }
}

/**
 * The editor browser's door to the network, the same one the command-line
 * browser uses. Checking only the address the agent asks for is not enough: a
 * redirect, a clicked link, a page's own request or a WebSocket could reach this
 * machine, the local network or a cloud metadata service, and the agent would
 * read the answer.
 */
export async function startEditorBrowserEgress(
  options: EditorBrowserEgressOptions,
): Promise<EditorBrowserEgress> {
  // The proxy reads this array on every connection, so it is changed in place.
  const allowHosts: string[] = [];
  const proxy = await startEgressProxy({
    allowHosts,
    resolve: options.resolve,
    onRefused: (reason) => {
      options.onRefused(editorRefusal(reason));
    },
  });
  return {
    launchOptions: {
      proxy: { server: proxy.server, bypass: BROWSER_PROXY_BYPASS },
      args: [...BROWSER_GUARD_ARGS],
    },
    allow: (origins) => {
      allowHosts.splice(0, allowHosts.length, ...allowedHostEntries(origins));
    },
    close: proxy.close,
  };
}
