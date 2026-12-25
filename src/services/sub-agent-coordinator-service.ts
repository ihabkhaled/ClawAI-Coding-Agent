import {
  subAgentGraphSchema,
  type SubAgentGraph,
  type SubAgentOutcome,
  type SubAgentTask,
  type SubAgentTaskStatus,
} from '../core/multi-agent-dag';
import { backoffMs } from '../core/retry-classifier';

import { classifyRuntimeFailure, isRetryingStrategy } from './runtime-recovery-policy';
import {
  SUB_AGENT_RETRY_TIMING,
  SUB_AGENT_RETRY_WAIT_SHARE,
} from './sub-agent-coordinator-service.constants';

import type { FileLeaseManager } from './file-lease-manager';
import type { RuntimeRecoveryRecord, RuntimeRecoveryStrategy } from './runtime-recovery-policy';
import type {
  SubAgentRetryTiming,
  SubAgentTaskSummary,
} from './sub-agent-coordinator-service.types';
import type { ParentRoute } from './sub-agent-handover';

export interface SubAgentExecutionPort {
  execute(
    task: SubAgentTask,
    steering: () => readonly string[],
    signal: AbortSignal,
    pinned?: ParentRoute,
  ): Promise<SubAgentOutcome>;
}

export interface SubAgentCoordinatorObserver {
  status(taskId: string, status: SubAgentTaskStatus, detail?: string): void;
  outcome(outcome: SubAgentOutcome): void;
}

export interface SubAgentWorkspacePort {
  prepare(task: SubAgentTask, signal: AbortSignal): Promise<void>;
  finalize(
    task: SubAgentTask,
    outcome: SubAgentOutcome,
    signal: AbortSignal,
  ): Promise<SubAgentOutcome>;
  abandon(task: SubAgentTask): Promise<void>;
}

interface TaskSpend {
  readonly tokens: number;
  readonly toolCalls: number;
  readonly modelTurns: number;
}

interface TaskRuntime {
  readonly task: SubAgentTask;
  controller: AbortController;
  readonly steering: string[];
  readonly recovery: RuntimeRecoveryRecord[];
  status: SubAgentTaskStatus;
  attempts: number;
  spent: TaskSpend;
  deadlineAt?: number;
  outcome?: SubAgentOutcome;
  /** Set while a retry waits out its backoff; calling it stops the timer. */
  cancelRetryWait?: (() => void) | undefined;
}

function epochsMatch(left: SubAgentTask['epochs'], right: SubAgentTask['epochs']): boolean {
  return (
    left.account === right.account &&
    left.workspace === right.workspace &&
    left.target === right.target &&
    left.policy === right.policy
  );
}

export class SubAgentCoordinatorService {
  private graph: SubAgentGraph | undefined;
  private tasks = new Map<string, TaskRuntime>();
  private paused = false;
  private stopped = false;
  /** The route of the graph in progress, when the host pinned one. No graph can name it. */
  private pinned: ParentRoute | undefined;
  private wake: (() => void) | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly executor: SubAgentExecutionPort,
    private readonly leases: FileLeaseManager,
    private readonly currentEpochs: () => SubAgentTask['epochs'],
    private readonly observer: SubAgentCoordinatorObserver,
    private readonly workspaces?: SubAgentWorkspacePort,
    private readonly timing: SubAgentRetryTiming = SUB_AGENT_RETRY_TIMING,
  ) {}

  async run(
    candidate: unknown,
    signal?: AbortSignal,
    admittedMaxConcurrency = 32,
    pinned?: ParentRoute,
  ): Promise<readonly SubAgentOutcome[]> {
    if (this.graph !== undefined) throw new Error('A sub-agent graph is already active');
    const graph = subAgentGraphSchema.parse(candidate);
    const maxConcurrency = this.admittedConcurrency(graph.maxConcurrency, admittedMaxConcurrency);

    this.graph = graph;
    this.pinned = pinned;
    this.stopped = false;
    this.tasks = new Map(
      graph.tasks.map((task) => [
        task.taskId,
        {
          task,
          controller: new AbortController(),
          steering: [],
          recovery: [],
          status: 'queued' as const,
          attempts: 0,
          spent: { tokens: 0, toolCalls: 0, modelTurns: 0 },
        },
      ]),
    );
    this.announce();
    const abort = () => {
      this.cancelAll();
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      while (!this.isTerminal()) {
        signal?.throwIfAborted();
        this.propagateDependencyFailures();
        const slots = maxConcurrency - this.occupiedSlots();
        const ready = this.ready().slice(0, Math.max(0, slots));
        for (const runtime of ready) void this.start(runtime);
        if (ready.length === 0) await this.waitForChange(signal);
      }
      return [...this.tasks.values()].flatMap(({ outcome }) =>
        outcome === undefined ? [] : [outcome],
      );
    } finally {
      signal?.removeEventListener('abort', abort);
      for (const runtime of this.tasks.values()) {
        this.endRetryWait(runtime);
        this.leases.release(runtime.task.taskId);
      }
      this.graph = undefined;
      this.announce();
    }
  }

  /**
   * The tasks of the graph in progress, in graph order, plus any task still
   * winding down after its graph was cancelled. A finished graph lists nothing.
   */
  list(): readonly SubAgentTaskSummary[] {
    return [...this.tasks.values()]
      .filter(({ status }) => this.graph !== undefined || status === 'running')
      .map(({ task, status, spent, outcome }) => ({
        taskId: task.taskId,
        goal: task.goal,
        status,
        // Usage arrives when an attempt ends, so a first attempt has none to report yet.
        tokens: outcome === undefined && spent.tokens === 0 ? undefined : spent.tokens,
      }));
  }

  /** Called when a graph or one of its tasks changes. The result stops listening. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private announce(): void {
    for (const listener of this.listeners) listener();
  }

  private admittedConcurrency(graphMaximum: number, admittedMaximum: number): number {
    if (!Number.isInteger(admittedMaximum) || admittedMaximum < 1 || admittedMaximum > 32) {
      throw new Error('Invalid admitted sub-agent concurrency');
    }
    return Math.min(graphMaximum, admittedMaximum);
  }

  steer(taskId: string, message: string): void {
    const runtime = this.requireTask(taskId);
    if (
      runtime.status !== 'queued' &&
      runtime.status !== 'running' &&
      runtime.status !== 'paused'
    ) {
      throw new Error('Cannot steer a terminal sub-agent');
    }
    runtime.steering.push(message.slice(0, 20_000));
    this.changed();
  }

  pause(): void {
    this.paused = true;
    for (const runtime of this.tasks.values()) {
      if (runtime.status === 'queued') runtime.status = 'paused';
    }
    this.changed();
  }

  resume(): void {
    this.paused = false;
    for (const runtime of this.tasks.values()) {
      if (runtime.status === 'paused') runtime.status = 'queued';
    }
    this.changed();
  }

  cancel(taskId: string): void {
    const runtime = this.requireTask(taskId);
    runtime.controller.abort(new Error('Sub-agent cancelled'));
    if (runtime.status === 'queued' || runtime.status === 'paused') {
      this.finish(
        runtime,
        this.withEarlierSpend(runtime, {
          taskId,
          status: 'cancelled',
          changedPaths: [],
          tokens: 0,
          toolCalls: 0,
          artifacts: [],
          findings: [],
        }),
      );
    }
  }

  cancelAll(): void {
    this.stopped = true;
    for (const taskId of this.tasks.keys()) this.cancel(taskId);
    this.changed();
  }

  private async start(runtime: TaskRuntime): Promise<void> {
    if (!epochsMatch(runtime.task.epochs, this.currentEpochs())) {
      const blocked = this.blocked(runtime, 'Runtime identity changed after task admission');
      this.finish(runtime, this.withEarlierSpend(runtime, blocked));
      return;
    }
    runtime.status = 'running';
    runtime.attempts += 1;
    this.observer.status(runtime.task.taskId, 'running');
    this.announce();
    try {
      await this.workspaces?.prepare(runtime.task, runtime.controller.signal);
      this.leases.acquire(
        runtime.task.taskId,
        runtime.task.worktreeId,
        runtime.task.writeSet,
        runtime.task.integrationSeams,
      );
    } catch (error) {
      await this.workspaces?.abandon(runtime.task);
      this.finish(
        runtime,
        this.blocked(runtime, error instanceof Error ? error.message : 'Lease rejected'),
      );
      return;
    }
    try {
      // maxRuntimeMs is the task ceiling, not a per-attempt allowance. Arming
      // it fresh on every retry made the real wall-clock bound
      // (maxRetries + 1) x maxRuntimeMs, so a task could run far longer than
      // its declared budget. The deadline is set on the first attempt and
      // every later attempt inherits whatever remains.
      runtime.deadlineAt ??= this.timing.now() + runtime.task.budget.maxRuntimeMs;
      const remainingMs = this.remainingMs(runtime);
      const timeout = setTimeout(() => {
        runtime.controller.abort(new Error('Sub-agent runtime budget exhausted'));
      }, remainingMs);
      let outcome: SubAgentOutcome;
      try {
        outcome = await this.executor.execute(
          runtime.task,
          () => [...runtime.steering],
          runtime.controller.signal,
          this.pinned,
        );
      } finally {
        clearTimeout(timeout);
      }
      outcome = await this.settleWorkspace(runtime, outcome);
      this.assertOutcome(runtime, outcome);
      this.concludeAttempt(runtime, outcome, false);
    } catch (error) {
      await this.workspaces?.abandon(runtime.task);
      this.concludeAttempt(
        runtime,
        {
          taskId: runtime.task.taskId,
          status: runtime.controller.signal.aborted ? 'cancelled' : 'failed',
          changedPaths: [],
          tokens: 0,
          toolCalls: 0,
          artifacts: [],
          findings: [],
          blocker: error instanceof Error ? error.message : 'Sub-agent failed',
        },
        true,
      );
    }
  }

  // A failed attempt is not automatically terminal. The recovery ladder decides
  // whether the same hypothesis may be tried again, and the task's own
  // `maxRetries` caps that independently, so neither can overrule the other.
  private concludeAttempt(runtime: TaskRuntime, outcome: SubAgentOutcome, thrown: boolean): void {
    runtime.spent = this.accumulatedSpend(runtime, outcome);
    if (outcome.status !== 'failed') {
      this.finish(runtime, this.withAccumulatedSpend(runtime, outcome));
      return;
    }
    const decision = classifyRuntimeFailure(
      {
        blocker: outcome.blocker ?? 'Sub-agent failed',
        thrown,
        mutating: runtime.task.writeSet.length > 0,
      },
      runtime.recovery,
    );
    runtime.recovery.push(decision);
    if (!this.mayRetry(runtime, decision.strategy)) {
      this.finish(runtime, this.withAccumulatedSpend(runtime, outcome));
      return;
    }
    // A retry needs its own controller: the previous attempt's may already be
    // aborted by the runtime-budget timeout or by a cancel, and reusing it
    // would make the new attempt fail instantly on an already-aborted signal.
    runtime.controller = new AbortController();
    runtime.status = 'queued';
    // Before the observer hears of it, so a cancel from there finds the wait.
    this.startRetryWait(runtime);
    this.observer.status(runtime.task.taskId, 'queued', decision.reason);
    this.changed();
  }

  // What usually failed (a busy or silent provider) needs a moment before it is
  // asked again. The task keeps its slot and its lease while it waits, so no
  // sibling can start in between and collide with that lease.
  private startRetryWait(runtime: TaskRuntime): void {
    // An attempt concluded twice (its announcement threw) keeps only one timer.
    this.endRetryWait(runtime);
    const delayMs = Math.min(
      backoffMs(runtime.attempts, this.timing.random),
      Math.floor(this.remainingMs(runtime) * SUB_AGENT_RETRY_WAIT_SHARE),
    );
    runtime.cancelRetryWait = this.timing.schedule(delayMs, () => {
      runtime.cancelRetryWait = undefined;
      this.changed();
    });
  }

  private endRetryWait(runtime: TaskRuntime): void {
    runtime.cancelRetryWait?.();
    runtime.cancelRetryWait = undefined;
  }

  private remainingMs(runtime: TaskRuntime): number {
    return Math.max(0, (runtime.deadlineAt ?? 0) - this.timing.now());
  }

  // Retrying a graph that is already stopping would re-queue a task nothing can
  // ever dispatch, leaving `run()` awaiting a wake-up that never comes.
  private mayRetry(runtime: TaskRuntime, strategy: RuntimeRecoveryStrategy): boolean {
    return (
      isRetryingStrategy(strategy) &&
      !this.stopped &&
      !runtime.controller.signal.aborted &&
      runtime.attempts <= runtime.task.budget.maxRetries
    );
  }

  // Every attempt spends real budget, so a retried task reports what all of its
  // attempts consumed rather than only the last one.
  private accumulatedSpend(runtime: TaskRuntime, outcome: SubAgentOutcome): TaskSpend {
    return {
      tokens: runtime.spent.tokens + outcome.tokens,
      toolCalls: runtime.spent.toolCalls + outcome.toolCalls,
      modelTurns: runtime.spent.modelTurns + (outcome.modelTurns ?? 0),
    };
  }

  private withAccumulatedSpend(runtime: TaskRuntime, outcome: SubAgentOutcome): SubAgentOutcome {
    return {
      ...outcome,
      tokens: runtime.spent.tokens,
      toolCalls: runtime.spent.toolCalls,
      ...(outcome.modelTurns === undefined ? {} : { modelTurns: runtime.spent.modelTurns }),
      attempts: runtime.attempts,
    };
  }

  // A task that stops before its next attempt still reports the earlier ones.
  private withEarlierSpend(runtime: TaskRuntime, outcome: SubAgentOutcome): SubAgentOutcome {
    return runtime.attempts === 0 ? outcome : this.withAccumulatedSpend(runtime, outcome);
  }

  // A succeeded task's worktree stays alive on purpose — its commit is only
  // reachable there until a later runtime.integration call cherry-picks it
  // onto the target branch and releases it. A task that failed, was blocked,
  // or was cancelled in-band (no thrown exception, so start()'s catch block
  // never runs) has no commit coming, and nothing else will ever release its
  // worktree — every retry of the same task then failed immediately with
  // "Sub-agent worktree is already active" until this released it here too.
  private async settleWorkspace(
    runtime: TaskRuntime,
    outcome: SubAgentOutcome,
  ): Promise<SubAgentOutcome> {
    if (outcome.status === 'succeeded' && this.workspaces !== undefined) {
      return this.workspaces.finalize(runtime.task, outcome, runtime.controller.signal);
    }
    await this.workspaces?.abandon(runtime.task);
    return outcome;
  }

  private assertOutcome(runtime: TaskRuntime, outcome: SubAgentOutcome): void {
    if (outcome.taskId !== runtime.task.taskId)
      throw new Error('Sub-agent returned another task identity');
    if (
      outcome.tokens > runtime.task.budget.maxTokens ||
      outcome.toolCalls > runtime.task.budget.maxToolCalls
    ) {
      throw new Error('Sub-agent exceeded its budget');
    }
    for (const path of outcome.changedPaths) {
      this.leases.assertPath(runtime.task.taskId, runtime.task.worktreeId, path);
    }
  }

  private finish(runtime: TaskRuntime, outcome: SubAgentOutcome): void {
    this.endRetryWait(runtime);
    runtime.status = outcome.status;
    runtime.outcome = outcome;
    this.leases.release(runtime.task.taskId);
    this.observer.status(runtime.task.taskId, outcome.status, outcome.blocker);
    this.observer.outcome(outcome);
    this.changed();
  }

  private ready(): TaskRuntime[] {
    if (this.paused || this.stopped) return [];
    return [...this.tasks.values()].filter(
      (runtime) =>
        runtime.status === 'queued' &&
        runtime.cancelRetryWait === undefined &&
        runtime.task.dependencies.every(
          (dependency) => this.tasks.get(dependency)?.status === 'succeeded',
        ),
    );
  }

  private propagateDependencyFailures(): void {
    for (const runtime of this.tasks.values()) {
      if (runtime.status !== 'queued' && runtime.status !== 'paused') continue;
      const failed = runtime.task.dependencies.find((dependency) => {
        const status = this.tasks.get(dependency)?.status;
        return status === 'failed' || status === 'blocked' || status === 'cancelled';
      });
      if (failed !== undefined)
        this.finish(runtime, this.blocked(runtime, `Dependency ${failed} did not succeed`));
    }
  }

  private blocked(runtime: TaskRuntime, blocker: string): SubAgentOutcome {
    return {
      taskId: runtime.task.taskId,
      status: 'blocked',
      changedPaths: [],
      tokens: 0,
      toolCalls: 0,
      artifacts: [],
      findings: [],
      blocker,
    };
  }

  private occupiedSlots(): number {
    return [...this.tasks.values()].filter(
      (runtime) => runtime.status === 'running' || runtime.cancelRetryWait !== undefined,
    ).length;
  }

  private isTerminal(): boolean {
    return (
      this.tasks.size > 0 &&
      [...this.tasks.values()].every(({ status }) =>
        ['succeeded', 'failed', 'cancelled', 'blocked'].includes(status),
      )
    );
  }

  private requireTask(taskId: string): TaskRuntime {
    const runtime = this.tasks.get(taskId);
    if (runtime === undefined) throw new Error('Unknown sub-agent task');
    return runtime;
  }

  private waitForChange(signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const abort = () => {
        reject(
          signal?.reason instanceof Error ? signal.reason : new Error('Sub-agent graph cancelled'),
        );
      };
      signal?.addEventListener('abort', abort, { once: true });
      this.wake = () => {
        signal?.removeEventListener('abort', abort);
        resolve();
      };
    });
  }

  private changed(): void {
    const wake = this.wake;
    this.wake = undefined;
    wake?.();
    this.announce();
  }
}
