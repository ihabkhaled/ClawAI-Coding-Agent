import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { PlatformEntry } from '../core/platforms/platform-catalog.types';

export interface PlatformConnectionDependencies {
  /** The USER value of `clawAI.mcpServers`, read now. */
  readonly readSetting: () => unknown;
  /** Replaces the USER value of `clawAI.mcpServers`. */
  readonly writeSetting: (value: unknown) => Promise<void>;
  /** The `mcpServers` block of the managed organization policy. */
  readonly organizationPolicy: () => unknown;
  readonly workspaceTrusted: () => boolean;
  readonly isSignedIn: (server: McpServerConfig) => Promise<boolean>;
  /** Deletes every saved token and registered client of exactly this server. */
  readonly forgetSignIn: (server: McpServerConfig) => Promise<void>;
}

/** Why a platform cannot be connected now. Nothing was written. */
export type PlatformRefusal =
  /** The setting holds something the MCP client cannot read; writing could lose it. */
  | { readonly code: 'setting-invalid'; readonly detail: string }
  | { readonly code: 'already-connected' }
  /** The user has their own server of that name, which is never replaced. */
  | { readonly code: 'name-taken' }
  | { readonly code: 'full' }
  | { readonly code: 'untrusted' }
  | { readonly code: 'policy'; readonly detail: string };

export type PlatformConnectionStatus =
  | { readonly kind: 'ready' }
  | { readonly kind: 'sign-in-needed' }
  | { readonly kind: 'refused'; readonly refusal: PlatformRefusal };

export interface PlatformConnection {
  readonly entry: PlatformEntry;
  readonly server: McpServerConfig;
  /** The user wrote or changed it: it is not what the catalogue would write. */
  readonly edited: boolean;
  readonly status: PlatformConnectionStatus;
}

export interface PlatformConnectionReport {
  readonly connections: readonly PlatformConnection[];
  /** Set when the setting could not be read, in which case the list is empty. */
  readonly settingError?: string;
}
