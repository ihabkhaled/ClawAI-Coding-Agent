import { billingPageForBackend } from '../core/billing-link';
import { describeLimitRefusal, limitRefusal, refusalCodeOf } from '../core/limit-refusal';

import { AGENT_SDK_DEFAULTS } from './agent-sdk.constants';
import { failurePayloadCode } from './runtime-failure';

import type { HeadlessStreamEvent } from '../headless/headless-session.types';
import type { AgentResult } from './create-agent.types';

/** What a limit refusal adds to a result: the sentence a person reads, and the platform code. */
export interface LimitFailure {
  readonly error: string;
  readonly limitCode: string;
}

function sentence(code: string, backendUrl: string | undefined): LimitFailure {
  const page =
    limitRefusal(code)?.action === 'none'
      ? undefined
      : billingPageForBackend(backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl);
  const link = page === undefined ? '' : ` Billing: ${page}`;
  return { error: `${describeLimitRefusal(code)}${link}`, limitCode: code };
}

/** The limit a runtime ending (`run.paused` or `run.failed`) reports, or nothing. */
export function limitFailureOfEvent(
  event: HeadlessStreamEvent,
  backendUrl: string | undefined,
): LimitFailure | undefined {
  const code = failurePayloadCode(event.payload);
  return limitRefusal(code) === undefined || code === undefined
    ? undefined
    : sentence(code, backendUrl);
}

/** The limit a thrown refusal (a refused start or result) reports, added to a failed result. */
export function limitFieldsOfError(
  error: unknown,
  backendUrl: string | undefined,
): Partial<Pick<AgentResult, 'error' | 'limitCode'>> {
  const code = refusalCodeOf(error);
  return code === undefined ? {} : sentence(code, backendUrl);
}
