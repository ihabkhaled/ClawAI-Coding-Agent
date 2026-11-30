import { limitRefusal } from '../core/limit-refusal';
import { failurePayloadCode } from '../sdk/runtime-failure';

import type { SubAgentOutcome } from '../core/multi-agent-dag';

/**
 * How a failed or credit-paused sub-agent run ends. The coordinator retries
 * `failed`; a limit refusal cannot succeed on a retry, so it is `blocked`.
 */
export function subAgentEndStatus(payload: Record<string, unknown>): SubAgentOutcome['status'] {
  return limitRefusal(failurePayloadCode(payload)) === undefined ? 'failed' : 'blocked';
}
