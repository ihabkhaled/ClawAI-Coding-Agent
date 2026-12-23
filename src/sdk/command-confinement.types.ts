import type { CommandSandboxMode, CommandSandboxReport } from '../core/command-sandbox.types';

/** One program about to start. */
export interface CommandConfineRequest {
  /** The name to run inside a container, where the host's paths do not exist. */
  readonly name: string;
  /** The file on this machine; undefined when it is not installed here. */
  readonly file: string | undefined;
  readonly arguments: readonly string[];
  readonly cwd: string;
  readonly environment: Readonly<Record<string, string>>;
}

/** What to start instead. */
export interface CommandConfinedLaunch {
  readonly executable: string;
  readonly arguments: readonly string[];
  readonly environment: Record<string, string>;
}

/** The sandbox bound to one workspace. */
export interface CommandConfinement {
  /** False when the program is found inside a container, not on this machine. */
  readonly needsHostFile: boolean;
  readonly wrap: (request: CommandConfineRequest) => CommandConfinedLaunch;
}

/** What `createCommandSandbox` takes; the editor's `clawAI.commandSandbox.*` settings, field for field. */
export interface AgentCommandSandboxOptions {
  readonly mode: CommandSandboxMode;
  readonly dockerImage?: string | undefined;
  readonly allowNetwork?: boolean | undefined;
  readonly allowedHosts?: readonly string[] | undefined;
  readonly deniedHosts?: readonly string[] | undefined;
}

/** A sandbox that is ready, to pass as `permissions.sandbox`. */
export interface AgentCommandSandbox {
  /** What confines commands, `none` included; show it to the person who asked for it. */
  readonly report: CommandSandboxReport;
  /** The confinement for one workspace; undefined when nothing confines. */
  readonly bind: (workspaceRoot: string) => CommandConfinement | undefined;
  /** Stops the domain proxy. Commands still running lose their network. */
  readonly close: () => Promise<void>;
}
