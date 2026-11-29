/**
 * Runs synchronous work under a time limit.
 *
 * A regular expression written by a model can run for hours, and nothing on the
 * same thread can interrupt it: not a timer, not an abort signal. The virtual
 * machine's watchdog can, so a search pattern runs inside it.
 */
import { Script, createContext } from 'node:vm';

import { SEARCH_FILE_TIME_LIMIT_MS, SEARCH_TOO_SLOW_MESSAGE } from './time-limited.constants';

const slot: { run?: (() => unknown) | undefined } = createContext({});
const script = new Script('run()');

function isTimeout(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';
}

/**
 * Guards `run` only when the pattern is a real regular expression. An escaped
 * literal cannot run away, and the watchdog costs a thread per call, which adds
 * up over thousands of files.
 */
export function searchWith<T>(isRegex: boolean, run: () => T): T {
  return isRegex ? withinSearchTimeLimit(run) : run();
}

export function withinSearchTimeLimit<T>(run: () => T, limitMs = SEARCH_FILE_TIME_LIMIT_MS): T {
  slot.run = run;
  try {
    return script.runInContext(slot, { timeout: limitMs }) as T;
  } catch (error: unknown) {
    if (isTimeout(error)) throw new Error(SEARCH_TOO_SLOW_MESSAGE);
    throw error;
  } finally {
    slot.run = undefined;
  }
}
