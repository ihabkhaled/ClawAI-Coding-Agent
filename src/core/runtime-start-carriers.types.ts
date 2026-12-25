import type { RoutingMode } from './configuration';
import type { ResearchMode } from './research-mode';

/**
 * The optional fields of a Runtime V2 run start. A server that predates them
 * refuses an unknown field, so each is set only when the server names it in
 * `startFields`.
 */
export interface RuntimeStartCarriers {
  /** The collected files, kept apart from the prompt: data, never instructions. */
  readonly workspaceContext?: string;
  /** A router mode other than automatic; only valid with no chosen model. */
  readonly routingMode?: RoutingMode;
  /** Web research the server runs before the first model turn. */
  readonly researchMode?: ResearchMode;
  /** What the user typed, for the server's intent detection. */
  readonly clientIntent?: string;
  /** Asks the server to refuse every tool call that is not a read. */
  readonly readOnly?: true;
  /** A plain question a person typed; only with `readOnly`. */
  readonly chatTurn?: true;
  /** This client shows a permission card; only with `chatTurn`. */
  readonly approvalCards?: true;
}
