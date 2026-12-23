import type { AgentResult } from '../sdk/create-agent.types';

/**
 * What `--output-format json` prints: the SDK's result, and what only the
 * command line adds.
 */
export interface HeadlessResult extends Omit<AgentResult, 'errorCode'> {
  readonly errorCode?: NonNullable<AgentResult['errorCode']> | 'OUTPUT_SCHEMA_MISMATCH';
  /** `--output-schema`: the answer as JSON, checked. Absent when it did not match. */
  readonly structuredOutput?: unknown;
}
