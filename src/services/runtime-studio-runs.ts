import { AsyncLocalStorage } from 'node:async_hooks';

import { FileLeaseService } from '../core/file-lease';
import { runAsOwner } from '../core/run-owner';

import type { FileTransactionService } from './file-transaction-service';
import type { RuntimeRunService } from './runtime-run-service';
import type { RuntimeStudioInput } from './runtime-studio.types';

interface RunSlot {
  readonly runtime?: RuntimeRunService;
  readonly runId?: string;
}

/**
 * Every Runtime V2 run alive in one window, keyed by its request.
 *
 * Each has its own service, run id and callbacks, so two conversations never
 * share a cancel, an approval or a file lease. A helper agent runs under an id of
 * its own; whatever it does counts as its conversation's.
 */
export class RuntimeStudioRuns {
  private readonly slots = new Map<RuntimeStudioInput, RunSlot>();
  /** The conversation the current work was started from, helpers included. */
  private readonly conversation = new AsyncLocalStorage<RuntimeStudioInput>();
  /** Runs that started (or resumed) as Plan; the promise holds for the whole run. */
  private readonly planned = new WeakSet<RuntimeStudioInput>();
  /** Who is writing which file; a lease of a run that ended is not honoured. */
  readonly leases = new FileLeaseService(
    (runId) => this.isActive(runId),
    (runId) => this.ownerOf(runId),
  );

  /** Where applied file changes are announced, so a run's panel can show the diff. */
  edits?: FileTransactionService['onDidApply'];

  pinPlan(input: RuntimeStudioInput): void {
    this.planned.add(input);
  }

  /** True when the run behind `runId` (a helper's counts as its conversation's) is a Plan run. */
  isPlanRun(runId?: string): boolean {
    const input = this.inputOf(runId);
    return input !== undefined && this.planned.has(input);
  }

  get count(): number {
    return this.slots.size;
  }

  /** Runs one request from its first step to its last, then frees what it held. */
  async during(input: RuntimeStudioInput, work: () => Promise<void>): Promise<void> {
    this.begin(input);
    try {
      await this.watching(input, () => this.asRequest(input, work));
    } finally {
      this.end(input);
    }
  }

  /**
   * Runs work as one request's without registering it: a resume registers only
   * once it has a run, and its helpers must still find it and not a newer one.
   */
  within<T>(input: RuntimeStudioInput, work: () => Promise<T>): Promise<T> {
    return this.watching(input, () => this.asRequest(input, work));
  }

  private asRequest<T>(input: RuntimeStudioInput, work: () => Promise<T>): Promise<T> {
    return runAsOwner(input.requestId, () => this.conversation.run(input, work));
  }

  /** While a run works its panel hears each applied change, and keeps only its own. */
  private async watching<T>(
    { onToolDiff }: RuntimeStudioInput,
    work: () => Promise<T>,
  ): Promise<T> {
    const heard = onToolDiff === undefined ? undefined : this.edits?.subscribe(onToolDiff);
    try {
      return await work();
    } finally {
      heard?.dispose();
    }
  }

  begin(input: RuntimeStudioInput): void {
    if (this.slots.has(input)) throw new Error('This request is already running');
    this.slots.set(input, {});
  }

  /** Records the service and run id of one run; without an input, the newest run is meant. */
  attach(runtime: RuntimeRunService, runId?: string, input?: RuntimeStudioInput): void {
    const key = input ?? this.newestKey();
    if (key === undefined) return;
    const id = runId ?? this.slots.get(key)?.runId;
    this.slots.set(key, { runtime, ...(id === undefined ? {} : { runId: id }) });
  }

  /** Records the service of a run, or forgets the run when it has none any more. */
  set(runtime: RuntimeRunService | undefined, runId?: string, input?: RuntimeStudioInput): void {
    if (runtime === undefined) this.end(input);
    else this.attach(runtime, runId, input);
  }

  /** Forgets a run and frees its file leases. */
  end(input: RuntimeStudioInput | undefined): void {
    const key = input ?? this.newestKey();
    if (key === undefined) return;
    const runId = this.slots.get(key)?.runId;
    this.slots.delete(key);
    if (runId !== undefined) this.leases.release(runId);
  }

  isActive(runId: string): boolean {
    return [...this.slots.values()].some((slot) => slot.runId === runId);
  }

  newestInput(): RuntimeStudioInput | undefined {
    return this.newestKey();
  }

  /** The newest run, for the few ports that cannot say which run is asking. */
  newestRunId(): string | undefined {
    return [...this.slots.values()].reverse().find((slot) => slot.runId !== undefined)?.runId;
  }

  /** The conversation's run id for a helper's; an id already known here is its own. */
  ownerOf(runId: string): string {
    const input = this.inputOf(runId);
    return (input === undefined ? undefined : this.slots.get(input)?.runId) ?? runId;
  }

  /** The request behind a run id; a helper's is the conversation that started it, else the newest. */
  inputOf(runId?: string): RuntimeStudioInput | undefined {
    if (runId !== undefined) {
      for (const [input, slot] of this.slots) if (slot.runId === runId) return input;
    }
    const started = this.conversation.getStore();
    return started !== undefined && this.slots.has(started) ? started : this.newestKey();
  }

  runtimeOf(runId: string | undefined): RuntimeRunService | undefined {
    return [...this.slots.values()].find((slot) => slot.runId === runId)?.runtime;
  }

  async cancelAll(): Promise<void> {
    const stops = [...this.slots.values()].flatMap((slot) => slot.runtime?.cancel() ?? []);
    await Promise.all(stops);
  }

  async cancel(runId: string): Promise<void> {
    await this.runtimeOf(runId)?.cancel();
  }

  private newestKey(): RuntimeStudioInput | undefined {
    return [...this.slots.keys()].at(-1);
  }
}
