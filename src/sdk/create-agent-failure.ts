import { headlessExitCode, outcomeFromError } from '../core/headless-outcome';
import { redactText } from '../core/redaction';
import { RuntimeHttpError } from '../headless/runtime-http-error';
import { forgetSharedSignIn } from '../headless/shared-sessions';

import { withoutInstructions } from './agent-inputs';
import { limitFieldsOfError } from './limit-failure';
import { guardedOutcome, stuckFields } from './repetition-guard-result';
import { describeBudgetTrip } from './run-budget';
import { isRunLostError } from './run-lost';
import { isServerBudgetError } from './server-budget';

import type { HeadlessOutcome } from '../core/headless-outcome.types';
import type { FailureContext } from './create-agent-failure.types';
import type { AgentConfig, AgentResult } from './create-agent.types';

/**
 * A run that failed after a tool was refused failed because of the refusal, and
 * the remedy is a permission, not a retry — so it is reported as blocked.
 */
export function withDenials(outcome: HeadlessOutcome, denied: number): HeadlessOutcome {
  return outcome === 'failed' && denied > 0 ? 'blocked' : outcome;
}

/** An error message with the credential and the operator instructions removed. */
export function redactedFailure(message: string, config: AgentConfig): string {
  const secret = 'token' in config.auth ? config.auth.token : config.auth.password;
  const withoutSecret = secret.length === 0 ? message : message.split(secret).join('[redacted]');
  return redactText(withoutInstructions(withoutSecret, config.systemPrompt));
}

/** The result of a run that threw: an exhausted guard, a cancel, a stuck loop, or a failure with a redacted reason. */
export function failedResult(error: unknown, context: FailureContext): AgentResult {
  const { trip, tally, session } = context;
  const stuck = context.aborted ? undefined : context.stuck;
  const outcome = guardedOutcome(
    trip === undefined
      ? withDenials(
          outcomeFromError(error, { aborted: context.aborted, signingIn: tally.signingIn }),
          tally.denied,
        )
      : 'exhausted',
    { trip, stuck },
  );
  const reason = error instanceof Error ? error.message : 'Agent run failed';
  const plain = trip === undefined && stuck === undefined;
  return {
    outcome,
    exitCode: headlessExitCode(outcome),
    toolCalls: tally.calls,
    deniedCalls: tally.denied,
    text: tally.text,
    ...(tally.runId.length === 0 ? {} : { runId: tally.runId }),
    ...(session.threadId === undefined ? {} : { threadId: session.threadId }),
    error: trip === undefined ? redactedFailure(reason, context.config) : describeBudgetTrip(trip),
    ...(plain ? plainEnding(error, outcome, context) : {}),
    ...stuckFields(stuck),
  };
}

/** What an ending no guard decided adds: budget, lost run, limit refusal or expired session. */
function plainEnding(
  error: unknown,
  outcome: HeadlessOutcome,
  context: FailureContext,
): Partial<AgentResult> {
  const expired = expiredSession(error, outcome, context);
  // The server refused the session, so a continuation signs in again.
  if (expired) forgetSharedSignIn(context.config.auth);
  return {
    ...endedFlags(error, context.tally.serverBudget),
    ...limitFieldsOfError(error, context.config.backendUrl),
    ...(expired ? { sessionExpired: true as const } : {}),
  };
}

/**
 * A 401 after the run started, with a password to sign in again: the access
 * token simply outlived a long run, so a continuation can renew it.
 */
function expiredSession(
  error: unknown,
  outcome: HeadlessOutcome,
  context: FailureContext,
): boolean {
  return (
    outcome === 'unauthenticated' &&
    !context.tally.signingIn &&
    'password' in context.config.auth &&
    error instanceof RuntimeHttpError &&
    error.status === 401
  );
}

/** Flags for a run that threw on the runtime's own budget, or that the runtime lost. */
function endedFlags(
  error: unknown,
  serverBudget: boolean,
): { budgetExhausted?: true; runLost?: true } {
  return {
    ...(serverBudget || isServerBudgetError(error) ? { budgetExhausted: true as const } : {}),
    ...(isRunLostError(error) ? { runLost: true as const } : {}),
  };
}
