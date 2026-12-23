import type { ExtensionSnapshot, ExtensionState } from '../core/extension-state';
import type { ModelTeamRunListener } from './model-team-run-watcher.types';

function agentPrompts(snapshot: ExtensionSnapshot): string[] {
  return snapshot.generationQueue.active.flatMap((job) =>
    job.kind === 'agent' ? [job.prompt] : [],
  );
}

/**
 * Tells when an agent run starts and when it has finished and settled.
 *
 * It only watches published state: nothing here can delay, change or fail a
 * run. A failed or cancelled run is not reported, since half a change is not
 * worth paying a reviewer for.
 */
export function watchAgentRuns(
  state: Pick<ExtensionState, 'subscribe'>,
  listener: ModelTeamRunListener,
): { dispose(): void } {
  const known = new Set<string>();
  const running = new Set<string>();
  let finishedTask: string | undefined;
  let isFirst = true;
  const stop = state.subscribe((snapshot) => {
    const prompts = agentPrompts(snapshot);
    for (const run of Object.values(snapshot.runtime.runs)) {
      if (run.status === 'running' && !known.has(run.runId)) {
        running.add(run.runId);
        if (!isFirst) listener.started();
      }
      known.add(run.runId);
      if (run.status === 'running' || !running.delete(run.runId)) continue;
      // Two runs at once: which words belong to which run is not known, so neither is used.
      if (run.status === 'completed') finishedTask = prompts.length === 1 ? (prompts[0] ?? '') : '';
    }
    isFirst = false;
    if (finishedTask === undefined || prompts.length > 0) return;
    const task = finishedTask;
    finishedTask = undefined;
    listener.finished(task);
  });
  return { dispose: stop };
}
