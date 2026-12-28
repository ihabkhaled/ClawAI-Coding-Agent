import { raceAbort } from '../core/abort-race';
import {
  GenerationQueue,
  type GenerationKind,
  type GenerationQueueSnapshot,
} from '../core/generation-queue';
import { RUN_STOP_GRACE_MS } from '../core/stop-grace.constants';

export interface GenerationSchedulerHooks {
  after(signal: AbortSignal): Promise<void>;
  before(): Promise<void>;
  /** How many generations may be active at once; read again at every pump. */
  capacity?(): number;
  dropped?(requestId: string): void;
  failed(error: unknown, requestId: string): Promise<void>;
  queueChanged(snapshot: GenerationQueueSnapshot): void;
  settled(requestId: string): void;
}

export interface GenerationScheduleOptions {
  concurrencyKey: string;
  modelLabel: string;
  retainedBytes?: number;
}

export function generationConcurrencyKey(sessionId: string, threadId?: string): string {
  return threadId === undefined ? `session:${sessionId}` : `thread:${threadId}`;
}

/**
 * One queue key per Runtime V2 conversation: two prompts in the same
 * conversation wait for each other, different conversations run side by side up
 * to the capacity the user allows (`clawAI.chat.maxConcurrentRuns`).
 */
export function runtimeConcurrencyKey(conversationOrRequestId: string): string {
  return `runtime:v2:${conversationOrRequestId}`;
}

export class GenerationScheduler {
  private readonly queue: GenerationQueue;

  constructor(private readonly hooks: GenerationSchedulerHooks) {
    this.queue = new GenerationQueue(
      (snapshot) => {
        hooks.queueChanged(snapshot);
      },
      (requestId) => {
        hooks.dropped?.(requestId);
        hooks.settled(requestId);
      },
      Date.now,
      hooks.capacity?.bind(hooks),
    );
  }

  /** Call after the capacity setting changed. */
  refreshCapacity(): void {
    this.queue.refresh();
  }

  enqueue(
    requestId: string,
    kind: GenerationKind,
    prompt: string,
    action: (signal: AbortSignal) => Promise<void>,
    options: GenerationScheduleOptions,
  ): Promise<void> {
    const completion = this.queue.enqueue({
      concurrencyKey: options.concurrencyKey,
      id: requestId,
      kind,
      modelLabel: options.modelLabel,
      prompt,
      ...(options.retainedBytes === undefined ? {} : { retainedBytes: options.retainedBytes }),
      run: (signal) => this.execute(requestId, signal, action),
    });
    if (this.queue.has(requestId)) {
      return completion;
    }
    return completion.catch((error: unknown) => {
      this.hooks.settled(requestId);
      throw error;
    });
  }

  cancelActive(): boolean {
    return this.queue.cancelActive();
  }

  cancel(requestId: string): boolean {
    return this.queue.cancel(requestId);
  }

  cancelAll(): boolean {
    return this.queue.cancelAll();
  }

  remove(requestId: string): boolean {
    return this.queue.remove(requestId);
  }

  dispose(): void {
    this.queue.dispose();
  }

  private async execute(
    requestId: string,
    signal: AbortSignal,
    action: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    try {
      // Stop only asks. This is what frees the lane when the work does not listen.
      await raceAbort(this.perform(signal, action), signal, RUN_STOP_GRACE_MS);
    } catch (error: unknown) {
      if (!signal.aborted) {
        await this.hooks.failed(error, requestId);
      }
    } finally {
      this.hooks.settled(requestId);
    }
  }

  private async perform(
    signal: AbortSignal,
    action: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    await this.hooks.before();
    await action(signal);
    if (!signal.aborted) {
      await this.hooks.after(signal);
    }
  }
}
