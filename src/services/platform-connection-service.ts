import { parseMcpConfig } from '../core/mcp/mcp-config';
import { mcpServerFingerprint } from '../core/mcp/mcp-fingerprint';
import { admitMcpServers, readMcpServerPolicy } from '../core/mcp/mcp-server-policy';
import { MAX_MCP_SERVERS } from '../core/mcp/mcp.constants';
import { findPlatform } from '../core/platforms/platform-catalog';
import { matchesPlatform } from '../core/platforms/platform-match';

import type { McpConfigLoad, McpServerConfig } from '../core/mcp/mcp.types';
import type { PlatformEntry } from '../core/platforms/platform-catalog.types';
import type { PlatformServerSetting } from '../core/platforms/platform-server.types';
import type {
  PlatformConnection,
  PlatformConnectionDependencies,
  PlatformConnectionReport,
  PlatformConnectionStatus,
  PlatformRefusal,
} from './platform-connection-service.types';

type SettingRecord = Readonly<Record<string, unknown>>;

function record(value: unknown): SettingRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as SettingRecord)
    : {};
}

function without(value: unknown, name: string): SettingRecord {
  return Object.fromEntries(Object.entries(record(value)).filter(([key]) => key !== name));
}

/**
 * Connects catalogue platforms by adding one server to the user's own MCP
 * setting, and disconnects them by taking it out again.
 *
 * It starts nothing and calls nothing. The MCP registry reads the setting, and
 * every listing and call still goes through its policy check and approval.
 * The setting is read again right before each write, so an entry the user added
 * while a dialog was open is kept.
 */
export class PlatformConnectionService {
  constructor(private readonly deps: PlatformConnectionDependencies) {}

  /** What is already known to stop this platform, before the user types anything. */
  blocked(entry: PlatformEntry): PlatformRefusal | undefined {
    const config = this.load();
    const [detail] = config.errors;
    if (detail !== undefined) return { code: 'setting-invalid', detail };
    const existing = config.servers.find((server) => server.name === entry.id);
    if (existing !== undefined) {
      return { code: matchesPlatform(entry, existing) ? 'already-connected' : 'name-taken' };
    }
    if (config.servers.length >= MAX_MCP_SERVERS) return { code: 'full' };
    const local = entry.transport.kind === 'stdio';
    return local && !this.deps.workspaceTrusted() ? { code: 'untrusted' } : undefined;
  }

  /** The verdict on the exact server that would be written. */
  refusal(entry: PlatformEntry, server: McpServerConfig): PlatformRefusal | undefined {
    return this.blocked(entry) ?? this.admission(server);
  }

  /** Writes the entry, or refuses and writes nothing. */
  async connect(
    entry: PlatformEntry,
    setting: PlatformServerSetting,
    server: McpServerConfig,
  ): Promise<PlatformRefusal | undefined> {
    const refusal = this.refusal(entry, server);
    if (refusal !== undefined) return refusal;
    const current = record(this.deps.readSetting());
    await this.deps.writeSetting({
      ...current,
      servers: { ...record(current.servers), [entry.id]: setting },
    });
    return undefined;
  }

  async list(): Promise<PlatformConnectionReport> {
    const config = this.load();
    const [settingError] = config.errors;
    if (settingError !== undefined) return { connections: [], settingError };
    const connections: PlatformConnection[] = [];
    for (const server of config.servers) {
      const entry = findPlatform(server.name);
      if (entry === undefined) continue;
      const edited = !matchesPlatform(entry, server);
      connections.push({ entry, server, edited, status: await this.status(server) });
    }
    return { connections };
  }

  /**
   * Forgets the sign-in, then removes the setting: if the first step fails the
   * entry is still listed and the user can try again. False when the entry is no
   * longer the one that was shown, in which case nothing is touched.
   */
  async disconnect(shown: McpServerConfig): Promise<boolean> {
    if (!this.isStill(shown)) return false;
    await this.deps.forgetSignIn(shown);
    if (!this.isStill(shown)) return false;
    const current = record(this.deps.readSetting());
    await this.deps.writeSetting({
      ...current,
      ...(current.servers === undefined ? {} : { servers: without(current.servers, shown.name) }),
      ...(current.mcpServers === undefined
        ? {}
        : { mcpServers: without(current.mcpServers, shown.name) }),
    });
    return true;
  }

  private isStill(shown: McpServerConfig): boolean {
    const now = this.load().servers.find((server) => server.name === shown.name);
    return now !== undefined && mcpServerFingerprint(now) === mcpServerFingerprint(shown);
  }

  private load(): McpConfigLoad {
    return parseMcpConfig(this.deps.readSetting(), 'user');
  }

  /** The registry's own admission rule, so a refusal here is a refusal there. */
  private admission(server: McpServerConfig): PlatformRefusal | undefined {
    const organization = readMcpServerPolicy(this.deps.organizationPolicy());
    const { refused } = admitMcpServers(
      [server],
      organization === undefined ? {} : { organization },
      this.deps.workspaceTrusted(),
    );
    const [first] = refused;
    if (first === undefined) return undefined;
    return first.code === 'MCP_WORKSPACE_UNTRUSTED'
      ? { code: 'untrusted' }
      : { code: 'policy', detail: first.reason };
  }

  private async status(server: McpServerConfig): Promise<PlatformConnectionStatus> {
    const refusal = this.admission(server);
    if (refusal !== undefined) return { kind: 'refused', refusal };
    return { kind: (await this.deps.isSignedIn(server)) ? 'ready' : 'sign-in-needed' };
  }
}
