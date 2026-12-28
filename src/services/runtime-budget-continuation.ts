import { RuntimeBudgetExhaustedError } from '../core/runtime/runtime-run-budget';
import { CONTINUATION_PROMPT, SERVER_BUDGET_EXHAUSTED_CODE } from '../sdk/server-budget.constants';

import {
  BUDGET_ENDING_MESSAGE_PATTERN,
  PANEL_AUTO_CONTINUE_MAX,
} from './runtime-budget-continuation.constants';
import { parseExplicitRunScope } from './runtime-explicit-scope';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ContinuationDependencies } from './runtime-budget-continuation.types';

function isBudgetEvent(event: RuntimeEvent): boolean {
  return (
    event.type === 'run.failed' &&
    JSON.stringify(event.payload).includes(SERVER_BUDGET_EXHAUSTED_CODE)
  );
}

function isBudgetError(error: unknown): boolean {
  return (
    error instanceof RuntimeBudgetExhaustedError ||
    (error instanceof Error && BUDGET_ENDING_MESSAGE_PATTERN.test(error.message))
  );
}

/** The user, or the policy, said no. A new run must not ask for it again. */
function wasRefused(event: RuntimeEvent): boolean {
  if (event.type === 'run.blocked') return true;
  const status = event.type === 'tool.completed' ? event.payload.status : undefined;
  return status === 'denied' || status === 'cancelled';
}

function didWork(event: RuntimeEvent): boolean {
  return event.type === 'tool.completed' && event.payload.status === 'succeeded';
}

/**
 * Runs the task, and carries on in a new run on the same thread each time one
 * ends only because its step allowance is spent. The user never has to type
 * "continue". It stops when the task ends any other way, when the user stops
 * it, when a run did no successful step, or after PANEL_AUTO_CONTINUE_MAX.
 */
export async function continueOnBudget<D extends ContinuationDependencies>(
  dependencies: D,
  run: (dependencies: D) => Promise<void>,
): Promise<void> {
  const { input } = dependencies;
  let current = dependencies;
  // A request with its own limits (one file only, at most N reads) is one run:
  // a new run would count its reads from zero again.
  const scoped = parseExplicitRunScope(input.prompt) !== undefined;
  let refused = false;
  for (let attempt = 0; ; attempt += 1) {
    let worked = false;
    let spent = false;
    const mayContinue = (): boolean =>
      !scoped && !refused && worked && !input.signal.aborted && attempt < PANEL_AUTO_CONTINUE_MAX;
    const onEvent = (event: RuntimeEvent): void => {
      worked ||= didWork(event);
      refused ||= wasRefused(event);
      if (isBudgetEvent(event)) {
        spent = true;
        // The ending that is about to be continued is not shown as a failure.
        if (mayContinue()) return;
      }
      input.onEvent(event);
    };
    try {
      await run({ ...current, input: { ...current.input, onEvent } });
    } catch (error) {
      if (!isBudgetError(error) || !mayContinue()) throw error;
      spent = true;
    }
    if (!spent || !mayContinue()) return;
    // The attachments went with the first run; they are on the thread already.
    const rest = { ...input };
    delete rest.fileIds;
    current = {
      ...dependencies,
      input: {
        ...rest,
        // The original request travels with it, so the task and its wording hold.
        prompt: `${CONTINUATION_PROMPT}\n\n${input.prompt}`,
        requestId: `${input.requestId}-c${String(attempt + 1)}`,
      },
    };
  }
}
