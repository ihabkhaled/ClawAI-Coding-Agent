import { randomUUID } from 'node:crypto';

import {
  interruptRuntimeStreamOperation,
  isTerminalRuntimeEvent,
  linkRuntimeAbortSignals,
  readRuntimeStreamEvent,
  recordRuntimeDispatchFailure,
  throwRuntimeDispatchFailure,
} from '../core/runtime/runtime-event-stream';
import { RuntimeRunEndedError } from '../core/runtime/runtime-invocation-registry';
import {
  reattachWhenIdle,
  createRuntimeStreamIdleTracker,
} from '../core/runtime/runtime-stream-idle';
import {
  RUNTIME_STREAM_IDLE_MS,
  RUNTIME_STREAM_PROGRESS_CEILING_MS,
} from '../core/runtime/runtime-stream-idle.constants';
import {
  asStreamTransportFailure,
  createCleanCloseAllowance,
  isResumableStreamFailure,
  streamResumeDelayMs,
  waitBeforeStreamResume,
} from '../core/runtime/runtime-stream-resume';
import { parseToolInvocation } from '../core/runtime/runtime-tool-contracts';
import { SseDecoder } from '../core/sse-decoder';

import type { RuntimeDispatchState } from '../core/runtime/runtime-event-stream.types';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type {
  RuntimeStreamIdleOptions,
  RuntimeStreamObserver,
  RuntimeStreamProgress,
  RuntimeStreamRuntimePort,
} from './runtime-event-stream-service.types';

export type {
  RuntimeStreamObserver,
  RuntimeStreamRuntimePort,
} from './runtime-event-stream-service.types';

/** Follows a runtime event stream and dispatches admitted tool requests. */
export class RuntimeEventStreamService {
  constructor(
    private readonly transport: BackendRuntimeTransport,
    private readonly idleOptions: RuntimeStreamIdleOptions = {},
  ) {}

  private idleTracker(): RuntimeStreamProgress['idle'] {
    return createRuntimeStreamIdleTracker(
      this.idleOptions.now ?? Date.now,
      this.idleOptions.idleMs ?? RUNTIME_STREAM_IDLE_MS,
      this.idleOptions.progressCeilingMs ?? RUNTIME_STREAM_PROGRESS_CEILING_MS,
    );
  }

  async follow(
    runId: string,
    runtime: RuntimeStreamRuntimePort,
    observer: RuntimeStreamObserver,
    signal: AbortSignal,
    initialCursor = -1,
  ): Promise<void> {
    // A mutable holder, because the cursor has to survive a stream that throws
    // partway through. Returning it only on success meant a broken connection
    // discarded every event already consumed, so a resumed stream would replay
    // work the run had done.
    if (!Number.isInteger(initialCursor) || initialCursor < -1) {
      throw new Error('Runtime stream cursor is invalid');
    }
    const progress: RuntimeStreamProgress = { cursor: initialCursor, idle: this.idleTracker() };
    const dispatchState: RuntimeDispatchState = {
      failureController: new AbortController(),
      pendingDispatches: new Set<Promise<void>>(),
    };
    const transportController = new AbortController();
    const unlinkTransportSignal = linkRuntimeAbortSignals(
      transportController,
      signal,
      dispatchState.failureController.signal,
    );
    let attempt = 0;
    const cleanCloses = createCleanCloseAllowance();
    const now = this.idleOptions.now ?? Date.now;
    try {
      while (!signal.aborted) {
        const openedAt = now();
        const cursorBefore = progress.cursor;
        try {
          const response = await interruptRuntimeStreamOperation(
            () =>
              this.transportBackendStream(runId, progress.cursor, transportController.signal).catch(
                asStreamTransportFailure,
              ),
            dispatchState,
            signal,
          );
          const terminal = await this.consume(
            response,
            runtime,
            observer,
            signal,
            progress,
            dispatchState,
          );
          attempt = 0;
          if (terminal) return;
          await this.pause(
            cleanCloses.delayBeforeReopen({
              progressed: progress.cursor > cursorBefore,
              openMs: now() - openedAt,
              pendingToolCalls: dispatchState.pendingDispatches.size,
            }),
            dispatchState,
            signal,
          );
        } catch (error: unknown) {
          // The server closing the stream cleanly was already survivable: the
          // loop reopened from the cursor. The connection breaking was not,
          // and the run has no reason to care which of the two happened —
          // its state is in the backend either way.
          attempt += 1;
          if (!isResumableStreamFailure(error, attempt, signal, dispatchState)) throw error;
          observer.onStreamResume?.(attempt, error);
          await waitBeforeStreamResume(streamResumeDelayMs(attempt), signal);
        }
      }
      signal.throwIfAborted();
    } finally {
      unlinkTransportSignal();
      transportController.abort();
    }
  }

  /** Waits before reopening; a cancel or a failed tool ends the wait at once. */
  private pause(
    delayMs: number,
    dispatchState: RuntimeDispatchState,
    signal: AbortSignal,
  ): Promise<void> {
    const wait = this.idleOptions.wait ?? waitBeforeStreamResume;
    return interruptRuntimeStreamOperation(() => wait(delayMs, signal), dispatchState, signal);
  }

  private transportBackendStream(
    runId: string,
    after: number,
    signal: AbortSignal,
  ): Promise<Response> {
    return this.transport.openStream(runId, after, signal);
  }

  /** Starts a requested tool locally. True means the run ended and the follow is done. */
  private dispatchRequestedTool(
    rawInvocation: unknown,
    runtime: RuntimeStreamRuntimePort,
    dispatchState: RuntimeDispatchState,
  ): boolean {
    // The run ended on this side while the backend was still streaming.
    // Nothing is left to dispatch into, and the frames that follow
    // describe a run the user has already stopped caring about.
    if (!runtime.hasActiveRun()) return true;
    const invocation = parseToolInvocation(rawInvocation);
    try {
      runtime.beginModelTurn(false, invocation.turnId);
    } catch (error: unknown) {
      // The run ended between the frame arriving and this turn opening
      // — the step just dispatched was denied or blocked. Nothing is
      // left to dispatch into; the sentence this used to raise reached
      // the user as the assistant's whole answer.
      if (error instanceof RuntimeRunEndedError) return true;
      throw error;
    }
    const dispatch = runtime
      .dispatch(invocation, {
        action: 'continue',
        nextTurnId: `turn_${randomUUID()}`,
      })
      .then(() => undefined)
      .catch((error: unknown) => {
        recordRuntimeDispatchFailure(dispatchState, error);
      })
      .finally(() => {
        dispatchState.pendingDispatches.delete(dispatch);
      });
    dispatchState.pendingDispatches.add(dispatch);
    return false;
  }

  private async consume(
    response: Response,
    runtime: RuntimeStreamRuntimePort,
    observer: RuntimeStreamObserver,
    signal: AbortSignal,
    progress: RuntimeStreamProgress,
    dispatchState: RuntimeDispatchState,
  ): Promise<boolean> {
    throwRuntimeDispatchFailure(dispatchState);
    if (response.body === null)
      asStreamTransportFailure(new Error('Runtime event stream has no response body'));
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const events = new SseDecoder();
    try {
      while (!signal.aborted) {
        const chunk = await interruptRuntimeStreamOperation(
          () => reader.read().catch(asStreamTransportFailure),
          dispatchState,
          signal,
        );
        if (chunk.done) {
          throwRuntimeDispatchFailure(dispatchState);
          return false;
        }
        for (const candidate of events.push(decoder.decode(chunk.value, { stream: true }))) {
          throwRuntimeDispatchFailure(dispatchState);
          if (candidate.type === 'HEARTBEAT') continue;
          const event = readRuntimeStreamEvent(candidate);
          if (event.sequence <= progress.cursor) continue;
          progress.cursor = event.sequence;
          progress.idle.recordEvent(event.type);
          throwRuntimeDispatchFailure(dispatchState);
          // Stop must not wait on the observer: it saves to disk and may hang.
          await interruptRuntimeStreamOperation(
            async () => observer.onEvent(event),
            dispatchState,
            signal,
          );
          if (
            event.type === 'tool.requested' &&
            this.dispatchRequestedTool(event.payload.invocation, runtime, dispatchState)
          ) {
            return true;
          }
          if (isTerminalRuntimeEvent(event)) {
            await interruptRuntimeStreamOperation(
              () => Promise.all(dispatchState.pendingDispatches).then(() => undefined),
              dispatchState,
              signal,
            );
            throwRuntimeDispatchFailure(dispatchState);
            return true;
          }
        }
        // Heartbeats never reset the idle window; a tool in flight holds it open.
        if (reattachWhenIdle(progress.idle, dispatchState)) return false;
      }
      signal.throwIfAborted();
      return false;
    } finally {
      void reader.cancel().catch(() => undefined);
    }
  }
}
