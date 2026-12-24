/**
 * What the user asked for in `clawAI.commandSandbox.mode`.
 *
 * `auto` is the default: it takes the strongest mechanism the host has and
 * reports `none` when it has nothing, so a computer without a sandbox (Windows,
 * for one) keeps working. `off` runs commands bounded but unconfined, and only
 * a person who chose it gets that. A named mechanism is a requirement: when the host cannot provide
 * it the command is refused rather than run unconfined under a false label.
 */
export type CommandSandboxMode = 'off' | 'auto' | 'bubblewrap' | 'seatbelt' | 'docker';

/** A mechanism that can actually confine a command. */
export type CommandSandboxMechanism = 'bubblewrap' | 'seatbelt' | 'docker';

/** Why a command runs without a sandbox. */
export type CommandSandboxNoneReason = 'disabled' | 'unavailable' | 'required-unavailable';

export interface CommandSandboxSettings {
  readonly mode: CommandSandboxMode;
  /**
   * True when a person or a policy set the mode, false when it is only the
   * default. The editor warns about a missing sandbox only for a choice someone made.
   */
  readonly explicit?: boolean | undefined;
  /** Image for the `docker` mechanism; empty means docker is not offered. */
  readonly dockerImage: string;
  /** Network stays off unless this is set, for every mechanism. */
  readonly allowNetwork: boolean;
  /**
   * Hosts a sandboxed command may reach when `allowNetwork` is true: `host`,
   * `host:port`, `*.example.com`, or `*` for any public host. With this list and
   * `deniedHosts` both empty the network is fully open, as before domain rules.
   */
  readonly allowedHosts: readonly string[];
  /** Hosts refused even when `allowedHosts` admits them. A name covers its subdomains. */
  readonly deniedHosts?: readonly string[] | undefined;
}

/** What the host was probed to have. */
export interface CommandSandboxHost {
  readonly platform: NodeJS.Platform;
  readonly bubblewrap: boolean;
  readonly sandboxExec: boolean;
  readonly docker: boolean;
  /** Home directory, whose credential stores are hidden from the command. */
  readonly homeDirectory: string;
  /** Temporary directories the command may write to, besides the workspace. */
  readonly temporaryDirectories: readonly string[];
  /** Credential paths under home that exist, so bubblewrap can mask them. */
  readonly existingCredentialPaths: readonly CommandSandboxCredentialPath[];
}

export interface CommandSandboxCredentialPath {
  readonly path: string;
  readonly kind: 'directory' | 'file';
}

export type CommandSandboxDecision =
  | { readonly mechanism: CommandSandboxMechanism }
  | { readonly mechanism: 'none'; readonly reason: CommandSandboxNoneReason };

/**
 * What a command result says about its own confinement.
 *
 * Stated per guarantee, like `SandboxGuarantees`, because "sandboxed" alone
 * hides which half a reader is being promised.
 */
export interface CommandSandboxReport {
  readonly sandbox: CommandSandboxMechanism | 'none';
  /** `workspace` when writes outside the workspace and temp dirs are refused. */
  readonly filesystem: 'workspace' | 'unconfined';
  /** `listed-hosts` when the only way out is the proxy that applies the domain rules. */
  readonly network: 'off' | 'on' | 'listed-hosts';
  readonly detail: string;
  /** Set when the failure looks like the sandbox's own doing; see `detectSandboxBlock`. */
  readonly blocked?: CommandSandboxBlock;
  /** Connections the domain rules refused while the command ran, when there were any. */
  readonly refusedConnections?: readonly string[];
}

/** What a sandbox stopped: the network, a write outside the workspace, or its own start. */
export type CommandSandboxBlockKind = 'network' | 'write' | 'start';

/** Why a command probably failed, written for the model; the person is asked separately. */
export interface CommandSandboxBlock {
  readonly kind: CommandSandboxBlockKind;
  readonly note: string;
}

/** The command to confine, after the host executable has been resolved. */
export interface CommandSandboxLaunch {
  /** Host path for bubblewrap and seatbelt; the bare name inside a container. */
  readonly executable: string;
  readonly arguments: readonly string[];
  readonly cwd: string;
  readonly workspaceRoot: string;
  /** Only the command's own declared variables cross into a container. */
  readonly declaredEnvironment: Readonly<Record<string, string>>;
}

/** What is actually spawned. */
export interface SandboxedSpawn {
  readonly executable: string;
  readonly arguments: readonly string[];
  /** Added to the child's environment: where its proxy is. Absent without domain rules. */
  readonly environment?: Readonly<Record<string, string>>;
}

/**
 * How a confined command reaches the egress proxy, its only way out.
 *
 * `loopback`: the sandbox shares the host's network but may connect to this one
 * port (Seatbelt). `socket`: the sandbox has a network of its own with nothing
 * in it (bubblewrap), so a small relay inside it carries connections to the
 * proxy's Unix socket.
 */
export type SandboxEgressRoute =
  | { readonly kind: 'loopback'; readonly port: number }
  | {
      readonly kind: 'socket';
      /** Private directory holding only the socket; mounted read-only in the sandbox. */
      readonly directory: string;
      readonly socketPath: string;
      /** A Node executable that runs the relay inside the sandbox. */
      readonly relayExecutable: string;
    };

/** The local proxy that applies the domain rules, as the launcher sees it. */
export interface CommandEgressPort {
  /** Starts the proxy if needed; rejects when it cannot run, and then so must the command. */
  readonly route: (mechanism: CommandSandboxMechanism) => Promise<SandboxEgressRoute>;
  /** Connections refused at or after this time (ms since the epoch). */
  readonly refusedSince: (since: number) => readonly string[];
}

/** Everything the runner needs to confine one command. */
export interface CommandSandboxPlan {
  readonly settings: CommandSandboxSettings;
  readonly host: CommandSandboxHost;
  readonly decision: CommandSandboxDecision;
}
