import { followedFile } from '../core/followed-file';

import type { FollowedFile } from '../core/followed-file.types';
import type { RuntimeSnapshot } from '../core/runtime/runtime-event-reducer';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';

interface TrackedRun {
  sequence: number;
  readonly requested: Map<string, FollowedFile>;
}

/**
 * Finds the file the running agent touched last.
 *
 * It only reads the run's event timeline, which `ExtensionState` already
 * publishes. A file counts when its call has succeeded, so a call the policy or
 * the user refused never opens anything.
 */
export class FollowAgentTracker {
  private readonly tracked = new Map<string, TrackedRun>();

  /** The newest file since the last call, or nothing. */
  next(runtime: Pick<RuntimeSnapshot, 'activeRunId' | 'runs'>): FollowedFile | undefined {
    for (const runId of this.tracked.keys()) {
      if (runtime.runs[runId] === undefined) this.tracked.delete(runId);
    }
    const run = runtime.activeRunId === undefined ? undefined : runtime.runs[runtime.activeRunId];
    if (run?.status !== 'running') return undefined;
    const tracked: TrackedRun = this.tracked.get(run.runId) ?? {
      sequence: -1,
      requested: new Map<string, FollowedFile>(),
    };
    this.tracked.set(run.runId, tracked);
    if (run.lastSequence <= tracked.sequence) return undefined;
    const fresh = run.timeline.filter((event) => event.sequence > tracked.sequence);
    tracked.sequence = run.lastSequence;
    let latest: FollowedFile | undefined;
    for (const event of fresh) latest = this.read(event, tracked.requested) ?? latest;
    return latest;
  }

  private read(
    event: RuntimeEvent,
    requested: Map<string, FollowedFile>,
  ): FollowedFile | undefined {
    const { invocation, invocationId, status } = event.payload;
    if (typeof invocationId !== 'string') return undefined;
    if (event.type === 'tool.requested') {
      const file = followedFile(invocation);
      if (file !== undefined) requested.set(invocationId, file);
      return undefined;
    }
    if (event.type !== 'tool.completed') return undefined;
    const file = requested.get(invocationId);
    requested.delete(invocationId);
    return status === 'succeeded' ? file : undefined;
  }
}
