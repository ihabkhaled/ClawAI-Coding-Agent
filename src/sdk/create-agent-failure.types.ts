import type { StuckInfo } from '../core/repetition-guard.types';
import type { AgentConfig } from './create-agent.types';
import type { RunBudgetTrip } from './run-budget.types';

/** What one run counts while it goes, for the result it ends with. */
export interface RunTally {
  denied: number;
  calls: number;
  text: string;
  signingIn: boolean;
  runId: string;
  serverBudget: boolean;
  failure: string;
  limitCode: string | undefined;
}

export interface FailureContext {
  readonly trip: RunBudgetTrip | undefined;
  readonly aborted: boolean;
  readonly tally: RunTally;
  readonly session: { threadId: string | undefined };
  readonly config: AgentConfig;
  readonly stuck: StuckInfo | undefined;
}
