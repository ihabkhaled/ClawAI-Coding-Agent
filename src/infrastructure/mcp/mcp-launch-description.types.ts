import type { McpServerOrigin } from '../../core/mcp/mcp.types';

/** The words of the approval detail; the host supplies them in the user's language. */
export interface McpLaunchLabels {
  readonly origin: (origin: McpServerOrigin) => string;
  readonly command: (value: string) => string;
  readonly args: (value: string) => string;
  readonly cwd: (value: string) => string;
  readonly env: (names: string) => string;
  readonly url: (value: string) => string;
  readonly headers: (names: string) => string;
  readonly unavailable: (reason: string) => string;
}
