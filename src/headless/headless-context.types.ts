import type { GoalSpendReading } from '../core/goal-spend.types';
import type { RuntimeTransportPort } from '../sdk/agent-sdk.types';
import type { HeadlessSessionStore } from './headless-session-store.types';
import type { McpLoginContext } from './mcp/mcp-login.types';
import type { PipedInput, PipedInputRequest } from './piped-input.types';
import type { SpendModelChoice } from './spend-guard.types';

/** What the process gives a command besides its arguments, environment and output. */
export interface HeadlessContext {
  readonly cwd: string;
  readonly signal?: AbortSignal;
  readonly transport?: RuntimeTransportPort;
  /**
   * A person is at the keyboard (see `isInteractiveInvocation`): only then does
   * the run report presence. Absent means unattended.
   */
  readonly interactive?: boolean;
  /** Where `--continue` finds the last thread; defaults to a file under the state directory. */
  readonly sessions?: HeadlessSessionStore;
  /** Opens a URL in a browser; supplied by the process only when a terminal is attached. */
  readonly openUrl?: (url: string) => void;
  /** Overrides for `--mcp-login`, so a test can reach a local authorization server. */
  readonly login?: Partial<McpLoginContext>;
  /** Reads standard input; absent when it is a terminal, which has nothing piped into it. */
  readonly readPiped?: (request: PipedInputRequest) => Promise<PipedInput>;
  /** Replaces the account read behind `--max-spend`. */
  readonly readSpend?: () => Promise<GoalSpendReading>;
  /** Replaces the price read behind `--max-spend`. */
  readonly readTokenRate?: (models: readonly SpendModelChoice[]) => Promise<number | undefined>;
}
