import { announceLifecycleEvent } from './lifecycle-announce';

import type { SubAgentOutcome, SubAgentTask } from '../core/multi-agent-dag';
import type { LifecycleEventPort } from './lifecycle-hook.types';
import type { SubAgentExecutionPort } from './sub-agent-coordinator-service';
import type { ParentRoute } from './sub-agent-handover';

/**
 * Runs each sub-agent attempt with the user's own hooks around it.
 *
 * A decorator on the executor rather than a coordinator observer, because an
 * observer is told and cannot refuse. A refused attempt ends as `blocked`,
 * which the coordinator does not retry and starts no dependent task after.
 */
export class HookedSubAgentExecutor implements SubAgentExecutionPort {
  constructor(
    private readonly inner: SubAgentExecutionPort,
    private readonly hooks: LifecycleEventPort,
  ) {}

  async execute(
    task: SubAgentTask,
    steering: () => readonly string[],
    signal: AbortSignal,
    pinned?: ParentRoute,
  ): Promise<SubAgentOutcome> {
    const subAgentId = task.taskId;
    const decision = await this.hooks.emit({ event: 'sub-agent-start', subAgentId }, signal);
    // A cancel during the hook is a cancel, not the hook's refusal.
    signal.throwIfAborted();
    if (decision.blocked) return refused(subAgentId);
    let outcome: SubAgentOutcome['status'] = 'failed';
    try {
      const result = await this.inner.execute(task, steering, signal, pinned);
      outcome = result.status;
      return result;
    } catch (error: unknown) {
      if (signal.aborted) outcome = 'cancelled';
      throw error;
    } finally {
      announceLifecycleEvent(this.hooks, { event: 'sub-agent-end', subAgentId, outcome });
    }
  }
}

function refused(taskId: string): SubAgentOutcome {
  return {
    taskId,
    status: 'blocked',
    changedPaths: [],
    tokens: 0,
    toolCalls: 0,
    artifacts: [],
    findings: [],
    blocker: 'A configured sub-agent-start hook refused this sub-agent.',
  };
}
