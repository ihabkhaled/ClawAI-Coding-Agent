import { runtimeToolTimeLimitMs } from '../core/runtime/runtime-tool-time-limit';
import {
  RUNTIME_TOOL_TIME_LIMIT_CODE,
  RUNTIME_TOOL_TIME_LIMIT_MESSAGE,
} from '../core/runtime/runtime-tool-time-limit.constants';

import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { TimeLimitedRun } from './runtime-tool-time-limit-run.types';

/** The failed result of a read that was abandoned. The run goes on. */
export const TOOL_TIME_LIMIT_OUTCOME = {
  status: 'failed',
  error: {
    code: RUNTIME_TOOL_TIME_LIMIT_CODE,
    message: RUNTIME_TOOL_TIME_LIMIT_MESSAGE,
    retryable: true,
    redactionApplied: false,
  },
} as const;

/**
 * Runs one call under its own time limit, when it has one, so a read that never
 * answers cannot use up the whole run. The run's own signal keeps its meaning:
 * when that aborts, the error is passed on as before.
 */
export async function runWithinToolTimeLimit<T>(
  invocation: ToolInvocation,
  runSignal: AbortSignal,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<TimeLimitedRun<T>> {
  const limitMs = runtimeToolTimeLimitMs(invocation);
  if (limitMs === undefined) return { expired: false, output: await run(runSignal) };
  const own = new AbortController();
  const timer = setTimeout(() => {
    own.abort(new Error('Tool time limit reached'));
  }, limitMs);
  try {
    return { expired: false, output: await run(AbortSignal.any([runSignal, own.signal])) };
  } catch (error: unknown) {
    if (own.signal.aborted && !runSignal.aborted) return { expired: true };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
