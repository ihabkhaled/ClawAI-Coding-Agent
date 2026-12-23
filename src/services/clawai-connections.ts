import { joinAppUrl } from '../core/configuration';
import { mergeMcpConfigs } from '../core/mcp/mcp-config';

import {
  connectionConfig,
  connectionServers,
  isConnectionServer,
} from './clawai-connections-servers';
import { ClawAiConnectionSession } from './clawai-connections-session';
import {
  CLAWAI_CONNECTIONS_FALLBACK_PATH,
  CLAWAI_TOOLS_CACHE_MS,
} from './clawai-connections.constants';

import type { AgentSource, AgentToolsView } from '../backend/clawai-connections-client.types';
import type { McpConfigLoad, McpServerConfig, McpSession } from '../core/mcp/mcp.types';
import type { ClawAiConnectionPorts } from './clawai-connections.types';

export interface ClawAiConnectionsOptions {
  /** True only when the user switched the feature on in their own settings. */
  readonly enabled: () => boolean;
  /** The ClawAI server's invoke address, or undefined while no server is configured. */
  readonly invokeUrl: () => string | undefined;
  /** Everything but the tool list, which this class caches. */
  readonly ports: Omit<ClawAiConnectionPorts, 'tools'>;
  /** Reads the list from the server; undefined when signed out or the server has no such route. */
  readonly fetchTools: () => Promise<AgentToolsView | undefined>;
  readonly now?: () => number;
}

/**
 * The user's own ClawAI connections as MCP servers of the coding agent.
 *
 * Off until the user switches it on, and then there is nothing to configure: the server lists what the
 * signed-in user has connected on the web, so the agent never asks for a platform token or a client secret.
 * `pluginConfig` and `wrapConnect` are the two places `McpServerRegistry` is given; the rest of the
 * approval, policy and untrusted-output path is the registry's own.
 */
export class ClawAiConnections {
  private snapshot: { readonly at: number; readonly view: AgentToolsView | undefined } | undefined;
  private known = new Map<string, AgentSource>();

  constructor(private readonly options: ClawAiConnectionsOptions) {}

  /**
   * The servers to merge into the registry's plugin list. Empty when off, signed out, an older server or any
   * failure: a broken lookup here must never take the user's other MCP servers down with it.
   */
  async pluginConfig(): Promise<McpConfigLoad> {
    const invokeUrl = this.options.invokeUrl();
    if (!this.options.enabled() || invokeUrl === undefined) return connectionConfig([]);
    const view = await this.tools().catch(() => undefined);
    if (view === undefined) {
      this.known = new Map();
      return connectionConfig([]);
    }
    const built = connectionServers(view, invokeUrl);
    this.known = built.sources;
    return connectionConfig(built.servers);
  }

  /** The registry's plugin list with these servers after it: a plugin never loses a name it already uses. */
  mergedPluginConfig(base?: () => Promise<McpConfigLoad>): () => Promise<McpConfigLoad> {
    return async () => {
      const own = await this.pluginConfig();
      return base === undefined ? own : mergeMcpConfigs(await base(), own);
    };
  }

  /** Wraps the registry's own connect: a server this class made gets a session, every other one is untouched. */
  wrapConnect(
    inner: (server: McpServerConfig, signal?: AbortSignal) => Promise<McpSession>,
  ): (server: McpServerConfig, signal?: AbortSignal) => Promise<McpSession> {
    return (server, signal) => {
      const invokeUrl = this.options.invokeUrl();
      const source = this.known.get(server.name);
      if (
        !this.options.enabled() ||
        invokeUrl === undefined ||
        source === undefined ||
        !isConnectionServer(server, invokeUrl, this.known)
      ) {
        return inner(server, signal);
      }
      return Promise.resolve(
        new ClawAiConnectionSession(source, { ...this.options.ports, tools: () => this.tools() }),
      );
    };
  }

  /** Forget the cached list, after the user connected a platform on the web. */
  refresh(): void {
    this.snapshot = undefined;
  }

  /** The web page where a platform is connected, joined to the site address the user configured. */
  connectionsPage(frontendUrl: string): string {
    return joinAppUrl(
      frontendUrl,
      this.snapshot?.view?.connectPath ?? CLAWAI_CONNECTIONS_FALLBACK_PATH,
    );
  }

  private async tools(): Promise<AgentToolsView | undefined> {
    const now = (this.options.now ?? Date.now)();
    if (this.snapshot !== undefined && now - this.snapshot.at < CLAWAI_TOOLS_CACHE_MS) {
      return this.snapshot.view;
    }
    const view = await this.options.fetchTools();
    this.snapshot = { at: now, view };
    return view;
  }
}
