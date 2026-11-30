/**
 * The editor's proxy support, as far as `node:http` sees it, for tests. The rule
 * is `createHttpPatch` of `@vscode/proxy-agent` (read in VS Code 1.106.0): the
 * proxy settings apply under `override` and `fallback`, and under `on` only to a
 * request that names no agent; so `agent: false` opts out under `on` alone. A
 * replaced agent announces its route with a `proxy` event before the request
 * gets its socket. Everything here stays on loopback.
 */
import http from 'node:http';
import net from 'node:net';

import { vi } from 'vitest';

export type EditorProxySupport = 'off' | 'on' | 'fallback' | 'override';

export interface EditorProxySettings {
  /** `http.proxySupport`. */
  readonly support: EditorProxySupport;
  /** What the editor resolved for the URL: `PROXY host:port` or `DIRECT`. */
  readonly route: string;
  /** The loopback port the replaced agent really dials. */
  readonly dial: number;
  /** The error an agent raises when it cannot reach the proxy. */
  readonly failure?: string;
}

type AgentWithHooks = http.Agent & {
  addRequest: (request: http.ClientRequest, options: unknown) => void;
};

function replacedAgent(settings: EditorProxySettings): http.Agent {
  const agent = new http.Agent() as AgentWithHooks;
  agent.createConnection = () => net.connect({ host: '127.0.0.1', port: settings.dial });
  const add = agent.addRequest.bind(agent);
  // The route is decided later, and announced before the socket is handed over.
  agent.addRequest = (request, options) => {
    queueMicrotask(() => {
      if (settings.failure === undefined) {
        request.emit('proxy', { proxy: settings.route });
        add(request, options);
      } else {
        const error = new Error(settings.failure);
        request.emit('proxy', { proxy: settings.route, error });
        // The way `agent-base` reports it: through the connection callback.
        agent.createConnection = (_options, callback) => {
          callback?.(error, undefined as never);
          return undefined;
        };
        add(request, options);
      }
    });
  };
  return agent;
}

/** Patches `http.request` until `vi.restoreAllMocks()`. */
export function useEditorProxy(settings: EditorProxySettings): void {
  const real = http.request.bind(http);
  vi.spyOn(http, 'request').mockImplementation(((options: http.RequestOptions, callback) => {
    const applies =
      settings.support === 'override' ||
      settings.support === 'fallback' ||
      (settings.support === 'on' && options.agent === undefined);
    return real(
      applies ? { ...options, agent: replacedAgent(settings) } : options,
      callback as (response: http.IncomingMessage) => void,
    );
  }) as typeof http.request);
}

/** Sends every request through one keep-alive pool, as the editor's direct route can. */
export function useSharedPool(pool: http.Agent): void {
  const real = http.request.bind(http);
  vi.spyOn(http, 'request').mockImplementation(((options: http.RequestOptions, callback) =>
    real(
      { ...options, agent: pool },
      callback as (response: http.IncomingMessage) => void,
    )) as typeof http.request);
}
