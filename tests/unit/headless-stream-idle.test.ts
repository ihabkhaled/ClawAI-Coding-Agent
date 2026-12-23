import { afterEach, describe, expect, it, vi } from 'vitest';

import { RuntimeStreamIdleError } from '../../src/core/runtime/runtime-stream-idle';
import { readRuntimeEvents } from '../../src/headless/runtime-event-stream';

import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';

const MINUTE = 60_000;

interface Frame {
  readonly type: string;
  readonly sequence?: number;
}
const HEARTBEAT: Frame = { type: 'HEARTBEAT' };

/** One connection: the given frames, then heartbeats for as long as it is read. */
function connection(frames: readonly Frame[]): Response {
  let index = 0;
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      pull: (controller) => {
        const frame = frames[index] ?? HEARTBEAT;
        index += 1;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
      },
    }),
  );
}

/** Reads the stream; `minutesFor` is how long passes before the event after each one is asked for. */
async function follow(
  connections: readonly (readonly Frame[])[],
  minutesFor: (event: HeadlessStreamEvent) => number,
) {
  let time = 0;
  const urls: string[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    urls.push(url);
    signals.push(init?.signal);
    return Promise.resolve(connection(connections[urls.length - 1] ?? []));
  });
  const sleep = vi.fn(() => Promise.resolve());
  const seen: string[] = [];
  let failure: unknown;
  try {
    for await (const event of readRuntimeEvents({
      baseUrl: 'https://claw.test/api/v1',
      token: 't',
      run: { runId: 'run-1', generation: 'g', threadId: 'thread-1' },
      retry: { sleep, now: () => time },
    })) {
      seen.push(event.type);
      time += minutesFor(event) * MINUTE;
    }
  } catch (error) {
    failure = error;
  }
  return { seen, failure, urls, sleep, signals };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the idle watchdog of the command line and SDK stream', () => {
  it('opens a heartbeat-only stream again once, then fails: heartbeats are not progress', async () => {
    const { failure, urls, sleep, signals, seen } = await follow([[], []], () => 5);

    expect(failure).toBeInstanceOf(RuntimeStreamIdleError);
    expect(seen).toEqual(['HEARTBEAT', 'HEARTBEAT', 'HEARTBEAT', 'HEARTBEAT']);
    expect(urls).toHaveLength(2);
    expect(sleep).not.toHaveBeenCalled();
    // Both connections are closed, so nothing keeps the process alive.
    expect(signals.map((signal) => signal?.aborted)).toEqual([true, true]);
  });

  it('goes on when the reopened stream delivers the rest of the run', async () => {
    const { failure, seen, urls } = await follow(
      [[{ type: 'model.delta', sequence: 1 }], [{ type: 'run.completed', sequence: 2 }]],
      (event) => (event.type === 'HEARTBEAT' ? 10 : 0),
    );

    expect(failure).toBeUndefined();
    expect(seen).toEqual(['model.delta', 'HEARTBEAT', 'run.completed']);
    expect(urls[1]).toContain('after=1');
  });

  it('does not count the time a local tool takes', async () => {
    const { failure, urls } = await follow(
      [
        [
          { type: 'tool.requested', sequence: 1 },
          HEARTBEAT,
          { type: 'run.completed', sequence: 2 },
        ],
      ],
      (event) => (event.type === 'tool.requested' ? 45 : 1),
    );

    expect(failure).toBeUndefined();
    expect(urls).toHaveLength(1);
  });

  it('does not let a run that only reports its status go on for ever', async () => {
    const status = Array.from({ length: 30 }, (_, index) => ({
      type: 'status.changed',
      sequence: index + 1,
    }));
    const { failure, urls } = await follow([status, []], () => 5);

    expect(failure).toBeInstanceOf(RuntimeStreamIdleError);
    expect(urls).toHaveLength(2);
  });

  it('starts over after a real event', async () => {
    const { failure, urls } = await follow(
      [
        [
          HEARTBEAT,
          { type: 'model.delta', sequence: 1 },
          HEARTBEAT,
          { type: 'run.completed', sequence: 2 },
        ],
      ],
      (event) => (event.type === 'HEARTBEAT' ? 9 : 0),
    );

    expect(failure).toBeUndefined();
    expect(urls).toHaveLength(1);
  });
});
