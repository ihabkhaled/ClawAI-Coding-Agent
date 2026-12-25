import type { RoutingMode } from '../core/configuration';
import type { Finding } from '../core/findings';
import type { ModelCostBand } from '../core/model-catalog';
import type { SubAgentTask } from '../core/multi-agent-dag';
import type { ReviewMyChangesService } from './review-my-changes-service';
import type { ReviewModel } from './review-my-changes-service.types';

/** The model the reviewers will use, as it is described before they start. */
export interface ReviewModelChoice {
  readonly label: string;
  /** The band only, never a rate; absent when the server did not say or the router chooses. */
  readonly costBand?: ModelCostBand;
  /** Absent when the router chooses. */
  readonly model?: ReviewModel;
  /** The router mode, when the router chooses. */
  readonly routingMode?: RoutingMode;
}

/** What the review commands need from outside their own module. */
export interface ReviewMyChangesCommandDependencies {
  readonly service: Pick<
    ReviewMyChangesService,
    'prepare' | 'run' | 'dismiss' | 'sendToFix' | 'clear'
  >;
  readonly workspaceTrusted: () => boolean;
  /** An agent run is using the sub-agents a review would need. */
  readonly agentBusy: () => boolean;
  /** The workspace root key to review, or `undefined` with no workspace open. */
  readonly currentRootKey: () => string | undefined;
  readonly currentEpochs: () => SubAgentTask['epochs'];
  readonly newRunId: () => string;
  /** The content of a `REVIEW.md` at the workspace root, when one exists. */
  readonly readReviewGuidance: () => Promise<string | undefined>;
  /** The branch a pull request from here would target. */
  readonly defaultBaseBranch: (rootKey: string) => Promise<string>;
  readonly isBranchName: (value: string) => boolean;
  readonly modelChoice: () => ReviewModelChoice;
  /** A finding still in the Problems panel, by its identity. */
  readonly findFinding: (findingKey: string) => Finding | undefined;
  /** Withdraws findings about files the change does not touch from the Findings view. */
  readonly withdraw: (findings: readonly Finding[]) => void;
  readonly logError: (message: string) => void;
}
