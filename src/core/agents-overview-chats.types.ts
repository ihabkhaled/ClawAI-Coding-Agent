import type { ExtensionSnapshot } from './extension-state';

/** The parts of the extension state that say what a conversation is doing. */
export type AgentOverviewChatState = Pick<
  ExtensionSnapshot,
  'agentRuns' | 'approvalRequest' | 'generationQueue' | 'questionRequest'
>;

/** A run picked up again after a restart: it is in no queue, so it is listed on its own. */
export interface AgentOverviewResumedRun {
  readonly runId: string;
  readonly label: string;
}
