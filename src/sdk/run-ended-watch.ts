import { isRunEndedRefusal } from '../core/runtime/runtime-run-ended';

import type { RunEndedWatch } from './run-ended-watch.types';

/**
 * Once the backend has ended a run, every command on it is refused
 * (`RUN_TERMINAL`). That refusal says nothing; the stream's last event carries
 * the reason (a quota, for one). So the refusal is held, no further tool runs,
 * and the stream is read to its end. Only a stream that never reports an ending
 * raises the refusal, which then means the runtime lost the run.
 */
export function runEndedWatch(): RunEndedWatch {
  let refusal: Error | undefined;
  return {
    unlessEnded: async (command) => {
      if (refusal !== undefined) return;
      try {
        await command();
      } catch (error: unknown) {
        if (!isRunEndedRefusal(error)) throw error;
        refusal = error;
      }
    },
    assertExplained: (terminalEvent, signal) => {
      if (terminalEvent !== undefined || signal?.aborted === true) return;
      if (refusal !== undefined) throw refusal;
    },
  };
}
