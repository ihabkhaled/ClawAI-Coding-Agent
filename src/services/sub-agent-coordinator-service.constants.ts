import type { SubAgentRetryTiming } from './sub-agent-coordinator-service.types';

/** A retry waits at most this share of the time the task has left, so it still has time to run. */
export const SUB_AGENT_RETRY_WAIT_SHARE = 0.5;

/** The globals are looked up at call time, so fake timers apply. */
export const SUB_AGENT_RETRY_TIMING: SubAgentRetryTiming = {
  now: () => Date.now(),
  random: () => Math.random(),
  schedule: (delayMs, done) => {
    const timer = setTimeout(done, delayMs);
    return () => {
      clearTimeout(timer);
    };
  },
};
