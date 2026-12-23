import { billingPageForBackend } from '../core/billing-link';
import { describeLimitRefusal, limitRefusal, refusalCodeOf } from '../core/limit-refusal';
import { describePasswordChange, isPasswordChangeRequired } from '../core/password-change';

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

/**
 * What a thrown refusal (a refused sign-in, start or result) about the account
 * reports, added to a failed result: a limit, or a password to change.
 */
export function limitFieldsOfError(
  error: unknown,
  backendUrl: string | undefined,
): Partial<Pick<AgentResult, 'error' | 'limitCode'>> {
  if (isPasswordChangeRequired(error)) {
    return { error: describePasswordChange(backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl) };
  }
  const code = refusalCodeOf(error);
  return code === undefined ? {} : sentence(code, backendUrl);
}
