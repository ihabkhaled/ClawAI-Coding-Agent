import type { AgentToolCategory } from './workspace-toolkit.types';

/** One tool that exists only behind its own switch and its own grant. */
export interface OptInTool {
  readonly name: string;
  readonly description: string;
  /** Every operation with the grant it needs. */
  readonly operations: Readonly<Record<string, AgentToolCategory>>;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  /** Operations that may run when nobody can approve; the others are denied then. */
  readonly runsUnasked: readonly string[];
  readonly execute: (
    operation: string,
    args: Readonly<Record<string, unknown>>,
    signal: AbortSignal | undefined,
  ) => Promise<unknown>;
}
