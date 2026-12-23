import { agentsOverviewRows } from '../core/agents-overview';
import { agentOverviewChats } from '../core/agents-overview-chats';

import type { AgentOverviewResumedRun } from '../core/agents-overview-chats.types';
import type { AgentOverviewInput, AgentOverviewRow } from '../core/agents-overview.types';
import type { AgentsOverviewSources } from './agents-overview-source.types';

/**
 * The live list behind the Agents view: chats and runs, sub-agents, background
 * processes and schedules, read from their owners each time.
 *
 * Nothing is copied into a second store, so the list cannot disagree with the
 * work. Listeners hear only a change a row shows: the state publishes on every
 * streamed event, and redrawing the tree that often would make it unusable.
 */
export class AgentsOverviewSource {
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribers: readonly (() => void)[];
  /** Run id to whether the request queue owns it, decided when the run is first seen. */
  private readonly queueOwned = new Map<string, boolean>();
  private current: readonly AgentOverviewRow[] = [];
  private shown = '[]';

  constructor(private readonly sources: AgentsOverviewSources) {
    const refresh = (): void => {
      this.refresh();
    };
    this.unsubscribers = [
      sources.state.subscribe(refresh),
      sources.subAgents.subscribe(refresh),
      sources.processes.subscribe(refresh),
      sources.schedules.subscribe(refresh),
    ];
    this.refresh();
  }

  readonly rows = (): readonly AgentOverviewRow[] => this.current;

  readonly count = (): number => this.current.filter((row) => row.waitingOnUser).length;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Drops a resumed run the user stopped, even if its last event never arrived. */
  forgetResumedRun(runId: string): void {
    this.queueOwned.set(runId, true);
    this.refresh();
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.listeners.clear();
  }

  private refresh(): void {
    const rows = agentsOverviewRows(this.input());
    const shown = JSON.stringify(rows);
    if (shown === this.shown) return;
    this.current = rows;
    this.shown = shown;
    for (const listener of this.listeners) listener();
  }

  private input(): AgentOverviewInput {
    return {
      chats: agentOverviewChats(this.sources.state.snapshot, this.resumedRuns()),
      subAgents: this.sources.subAgents.list(),
      backgroundProcesses: this.sources.processes
        .list()
        .filter(({ lifecycle }) => lifecycle === 'running' || lifecycle === 'paused')
        .map(({ receipt, title, lifecycle }) => ({
          sessionId: receipt.sessionId,
          title,
          lifecycle,
          startedAt: Date.parse(receipt.startedAt),
        })),
      scheduledRuns: this.sources.schedules.list(),
    };
  }

  /**
   * Runs the editor picked up again after a restart. They never pass through the
   * request queue, so a run that first appears while no agent request is active
   * is one of them; every other run is already listed as its request.
   */
  private resumedRuns(): readonly AgentOverviewResumedRun[] {
    const { generationQueue, runtime } = this.sources.state.snapshot;
    const requestActive = generationQueue.active.some(({ kind }) => kind === 'agent');
    for (const runId of this.queueOwned.keys()) {
      if (runtime.runs[runId] === undefined) this.queueOwned.delete(runId);
    }
    for (const runId of Object.keys(runtime.runs)) {
      if (!this.queueOwned.has(runId)) this.queueOwned.set(runId, requestActive);
    }
    return Object.values(runtime.runs)
      .filter(({ runId, status }) => status === 'running' && this.queueOwned.get(runId) === false)
      .map(({ runId }) => ({ runId, label: this.sources.resumedRunLabel }));
  }
}
