import type { ToolLimitValues } from '../core/tool-limits.types';
import type { WriteScope } from '../sdk/write-scope.types';

/** The shape of a `tool.requested` payload, as far as this runner needs it. */
export interface ToolRequestPayload {
  readonly invocationId?: string;
  readonly operation?: string;
  readonly toolName?: string;
  readonly invocation?: { readonly arguments?: Record<string, unknown> };
}

/** The boundaries a headless tool call must stay inside. */
export interface ToolLimits {
  readonly workspace: string;
  readonly allowedExecutables: readonly string[];
  /** A sandbox confines this run's commands; git writes must not run what they could plant. */
  readonly commandsConfined?: boolean | undefined;
  /** When set, every file and git change is checked against it; see `write-scope.ts`. */
  readonly writeScope?: WriteScope | undefined;
  /** The user's `exclude` globs: files they name are private, like those in an ignore file. */
  readonly privateExclude?: readonly string[] | undefined;
  /** A sub-agent's folder inside a bigger workspace: the lists that stand above it still count. */
  readonly privateAbove?: PrivateAbove | undefined;
  /** Resolved search, read, list and command limits; absent means the SDK's own defaults. */
  readonly toolLimits?: ToolLimitValues | undefined;
}

/** The workspace a folder belongs to, and where the folder is in it (`/`-separated). */
export interface PrivateAbove {
  readonly workspace: string;
  readonly folder: string;
}
