import type { McpServerConfig } from '../mcp/mcp.types';

export type PlatformInputValues = Readonly<Record<string, string>>;

export type PlatformInputProblem = 'missing' | 'too-long' | 'pattern' | 'unsafe';

/** One entry of the `clawAI.mcpServers` setting, as it is written. Never holds a secret. */
export type PlatformServerSetting = Readonly<Record<string, unknown>>;

export interface PlatformServerOptions {
  /** The client the user registered with the vendor, when the platform needs one. */
  readonly clientId?: string;
  /** The vendor issued a client secret too. A flag: the OAuth flow asks for the value. */
  readonly hasClientSecret?: boolean;
  /** The user name of `Authorization: Basic`. Not a secret. */
  readonly username?: string;
}

export type PlatformServerResult =
  | {
      readonly ok: true;
      readonly setting: PlatformServerSetting;
      readonly server: McpServerConfig;
    }
  | {
      readonly ok: false;
      /** `address`: the values would lead somewhere the catalogue does not name. */
      readonly problem: PlatformInputProblem | 'address' | 'client-id' | 'username' | 'invalid';
      readonly inputId?: string;
    };
