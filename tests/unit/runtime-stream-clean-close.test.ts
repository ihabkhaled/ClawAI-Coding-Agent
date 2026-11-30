import { describe, expect, it, vi } from 'vitest';

import { RUNTIME_STREAM_EMPTY_CLOSE_LIMIT } from '../../src/core/runtime/runtime-stream-resume.constants';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';

import type { RuntimeCommandBinding } from '../../src/backend/backend-client.types';

const RUN_ID = 'run-id-0001';

function sse(...events: object[]): Response {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
}

function frame(sequence: number, type: string): object {
  return {
    schemaVersion: '2.0',
    eventId: `event-id-${String(sequence)}`,
    runId: RUN_ID,
    sequence,
    timestamp: '2026-11-30T10:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'workspace',
    epochs: { account: 1, workspace: 2, target: 3, policy: 4 },
    payload: {},
  };
}

function harness(answer: (open: number) => Response, now: () => number = () => 0) {
  const waits: number[] = [];
  let opens = 0;
  const binding: RuntimeCommandBinding = {
    threadId: 'thread-id-0001',
    runId: RUN_ID,
    generation: 'generation-id-0001',
    epochs: { account: 1, workspace: 2, target: 3, policy: 4 },
  };
  const transport = new BackendRuntimeTransport(
    () => ({
      cancelRuntime: vi.fn(),
      startRuntime: vi.fn(),
      steerRuntime: vi.fn(),
      submitRuntimeResult: vi.fn(),
      openRuntimeStream: vi.fn(() => {
        opens += 1;
        if (opens > 100) throw new Error('the stream was reopened without bound');
        return Promise.resolve(answer(opens));
      }),
    }),
    { delete: async () => undefined, load: async () => binding, save: async () => undefined },
  );
  const service = new RuntimeEventStreamService(transport, {
    now,
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  });
  const follow = (signal = new AbortController().signal) =>
    service.follow(
      RUN_ID,
      { beginModelTurn: vi.fn(), dispatch: vi.fn(), hasActiveRun: () => true },
      { onEvent: vi.fn() },
      signal,
    );
  return { follow, waits, opens: () => opens };
}

describe('a run stream the server closes cleanly', () => {
  it('stops after a bounded number of reopens that bring nothing new, waiting between them', async () => {
    const h = harness(() => sse());

    await expect(h.follow()).rejects.toThrow(/closed before the run ended/u);

    expect(h.opens()).toBe(RUNTIME_STREAM_EMPTY_CLOSE_LIMIT + 1);
    expect(h.waits).toHaveLength(RUNTIME_STREAM_EMPTY_CLOSE_LIMIT);
    expect(Math.min(...h.waits)).toBeGreaterThan(0);
    expect(h.waits.at(-1)).toBeGreaterThan(h.waits[0] ?? 0);
  });

  it('counts a replay of old events as nothing new', async () => {
    const h = harness(() => sse(frame(0, 'run.created')));

    await expect(h.follow()).rejects.toThrow(/closed before the run ended/u);

    expect(h.opens()).toBe(RUNTIME_STREAM_EMPTY_CLOSE_LIMIT + 2);
  });

  it('waits before every reopen, and starts the allowance again after progress', async () => {
    const total = RUNTIME_STREAM_EMPTY_CLOSE_LIMIT * 2;
    const h = harness((open) =>
      open > total
        ? sse(frame(total + 1, 'run.completed'))
        : open % 5 === 0
          ? sse(frame(open, 'run.phase.changed'))
          : sse(),
    );

    await expect(h.follow()).resolves.toBeUndefined();

    expect(h.waits).toHaveLength(total);
    expect(Math.min(...h.waits)).toBeGreaterThan(0);
  });

  it('does not count a connection that stayed open for a while', async () => {
    let clock = 0;
    const h = harness(
      (open) => {
        clock += 20_000;
        return open > RUNTIME_STREAM_EMPTY_CLOSE_LIMIT * 3
          ? sse(frame(1, 'run.completed'))
          : sse({ type: 'HEARTBEAT' });
      },
      () => clock,
    );

    await expect(h.follow()).resolves.toBeUndefined();
  });

  it('stops waiting as soon as the run is cancelled', async () => {
    const abort = new AbortController();
    const h = harness((open) => {
      if (open === 2) abort.abort(new Error('cancelled by the user'));
      return sse();
    });

    await expect(h.follow(abort.signal)).rejects.toThrow(/cancelled by the user/u);
    expect(h.opens()).toBeLessThanOrEqual(2);
  });
});
