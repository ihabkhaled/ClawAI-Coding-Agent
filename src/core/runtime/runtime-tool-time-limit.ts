import { classifiedOperation } from './runtime-operation-classification';
import {
  RUNTIME_READ_TIME_LIMIT_MS,
  RUNTIME_TIME_LIMITED_TOOLS,
} from './runtime-tool-time-limit.constants';

/**
 * The time limit of one call, or `undefined` when only the run deadline bounds it.
 *
 * Only a read can have one: an abandoned call may still finish in the
 * background, which is harmless for a read and not for a change.
 */
export function runtimeToolTimeLimitMs(call: {
  readonly toolName: string;
  readonly operation: string;
}): number | undefined {
  if (!RUNTIME_TIME_LIMITED_TOOLS.includes(call.toolName)) return undefined;
  const effect = classifiedOperation(call.toolName, call.operation)?.effect;
  return effect === 'read' ? RUNTIME_READ_TIME_LIMIT_MS : undefined;
}
