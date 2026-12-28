import { FOREGROUND_COMMAND_MAX_TIMEOUT_MS } from './command-timeout.constants';

/**
 * The model's command with its foreground wait capped. Call it on the path that
 * blocks the run, after background and yielding commands have been routed away.
 * Quality gates and engine pulls do not come through it and keep their budgets.
 */
export function capForegroundTimeout<T extends { readonly timeoutMs: number }>(command: T): T {
  return { ...command, timeoutMs: Math.min(command.timeoutMs, FOREGROUND_COMMAND_MAX_TIMEOUT_MS) };
}
