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
  /**
   * The conversation of the run that started a sub-agent's run, sent with its
   * web research so the server holds connected-app words off the web. A server
   * that predates it refuses it, and the start is sent once more without.
   */
  readonly parentThreadId?: string;
  /** What the user typed, for the server's intent detection. */
  readonly clientIntent?: string;
  /** Asks the server to refuse every tool call that is not a read. */
  readonly readOnly?: true;
  /** A plain question a person typed; only with `readOnly`. */
  readonly chatTurn?: true;
  /** This client shows a permission card; only with `chatTurn`. */
  readonly approvalCards?: true;
  /**
   * The server may read a pasted link or a large attachment for this run. This
   * client has marked the conversation, so later changes are put to the person.
   */
  readonly outsideReading?: true;
}
