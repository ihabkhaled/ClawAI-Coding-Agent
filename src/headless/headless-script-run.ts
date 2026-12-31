import { headlessExitCode } from '../core/headless-outcome';

import { withStructuredOutput } from './structured-output';

import type { Agent, AgentEvent, AgentRunCallOptions } from '../sdk/create-agent.types';
import type { HeadlessInvocation } from './headless-args.types';
import type { HeadlessResult } from './headless-result.types';
import type { OutputSchema } from './output-schema.types';
import type { SpendGuard } from './spend-guard.types';

interface RunContext {
  readonly agent: Agent;
  readonly invocation: HeadlessInvocation;
  readonly title: string;
  readonly signal: AbortSignal | undefined;
  readonly onEvent: (event: AgentEvent) => void;
}

/** What is left of a total limit; `undefined` when none was set, and at most zero when it is used up. */
function remaining(limit: number | undefined, used: number): number | undefined {
  return limit === undefined ? undefined : limit - used;
}

function callOptions(
  context: RunContext,
  used: { readonly toolCalls: number; readonly ms: number },
): AgentRunCallOptions {
  const { invocation } = context;
  return {
    title: context.title,
    maxTurns: invocation.maxTurns,
    maxToolCalls: remaining(invocation.maxToolCalls, used.toolCalls),
    maxDurationMs: remaining(invocation.maxDurationMs, used.ms),
    budgetProfile: invocation.budgetProfile,
    autoContinue: invocation.autoContinue,
    signal: context.signal,
    onEvent: context.onEvent,
  };
}

/**
 * One run, then as many correction questions as the schema needs. A question is
 * only asked while the call and time limits of the whole command have room left.
 */
export async function runWithSchema(
  context: RunContext,
  prompt: string,
  schema: OutputSchema | undefined,
): Promise<HeadlessResult> {
  const started = Date.now();
  const first = await context.agent.run(prompt, {
    ...callOptions(context, { toolCalls: 0, ms: 0 }),
    // The argument alone: `prompt` may also hold piped text, which is not the person's words.
    typedWords: context.invocation.prompt,
  });
  if (schema === undefined) return first;
  return withStructuredOutput(first, schema, async (question, used) => {
    const ms = Date.now() - started;
    const { maxToolCalls, maxDurationMs } = context.invocation;
    const spent =
      (maxToolCalls !== undefined && maxToolCalls - used.toolCalls <= 0) ||
      (maxDurationMs !== undefined && maxDurationMs - ms <= 0);
    if (spent || context.signal?.aborted === true) return undefined;
    return context.agent.run(question, callOptions(context, { toolCalls: used.toolCalls, ms }));
  });
}

/**
 * Ends the run when the account has spent what `--max-spend` allows. The guard
 * only aborts; this reads that abort as `exhausted` (exit 5), not as a Ctrl-C,
 * unless the person really cancelled.
 */
export function readAsSpent(
  result: HeadlessResult,
  guard: SpendGuard | undefined,
  cancelledByPerson: boolean,
): HeadlessResult {
  const reason = guard?.tripped();
  if (reason === undefined || cancelledByPerson || result.outcome === 'completed') return result;
  return {
    ...result,
    outcome: 'exhausted',
    exitCode: headlessExitCode('exhausted'),
    error: reason,
  };
}

/** A signal that follows the caller's and also ends when the spend guard trips. */
export function guardedSignal(
  caller: AbortSignal | undefined,
  guard: SpendGuard | undefined,
): { readonly signal: AbortSignal | undefined; readonly stop: () => void } {
  if (guard === undefined) return { signal: caller, stop: () => undefined };
  const controller = new AbortController();
  const relay = (): void => {
    controller.abort();
  };
  caller?.addEventListener('abort', relay, { once: true });
  if (caller?.aborted === true) relay();
  const stopWatching = guard.watch(relay);
  return {
    signal: controller.signal,
    stop: () => {
      stopWatching();
      caller?.removeEventListener('abort', relay);
    },
  };
}
