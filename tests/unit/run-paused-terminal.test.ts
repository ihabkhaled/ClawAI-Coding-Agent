import { describe, expect, it, vi } from 'vitest';

import {
  createRuntimeSnapshot,
  isRuntimeRunEnded,
  reduceRuntimeEvent,
} from '../../src/core/runtime/runtime-event-reducer';
import { RUNTIME_TERMINAL_EVENT_TYPES } from '../../src/core/runtime/runtime-terminal-events.constants';
import { readRuntimeEvents } from '../../src/headless/runtime-event-stream';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { createAgent } from '../../src/sdk/create-agent';
import { isRateLimitedTerminal } from '../../src/sdk/model-fallback';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { isRateLimitedFailure } from '../../src/services/runtime-studio-fallback';

import type { RuntimeCommandBinding } from '../../src/backend/backend-client.types';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';
import type { RuntimeTransportPort } from '../../src/sdk/agent-sdk.types';

const RUN_ID = 'run-id-0001';

function frame(
  sequence: number,
  type: string,
  payload: Record<string, unknown> = {},
): RuntimeEvent {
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
    payload,
  };
}

const creditReason = {
  reason: { code: 'PAYG_CREDIT_EXHAUSTED', message: 'Insufficient pay-as-you-go credit' },
};

describe('run.paused ends a run', () => {
  it('is a terminal event, read from the one list every client uses', () => {
    expect(RUNTIME_TERMINAL_EVENT_TYPES).toContain('run.paused');
    expect(isRuntimeRunEnded('run.paused')).toBe(true);
  });

  it('is admitted by the reducer with its reason, as a failed run that accepts nothing more', () => {
    const created = reduceRuntimeEvent(createRuntimeSnapshot(), frame(0, 'run.created'));
    const paused = reduceRuntimeEvent(created, frame(1, 'run.paused', creditReason));

    expect(paused.runs[RUN_ID]?.status).toBe('failed');
    expect(() => reduceRuntimeEvent(paused, frame(2, 'run.completed'))).toThrow();
  });

  it('ends the editor follow loop without opening the stream again', async () => {
    const opened = vi.fn(() =>
      Promise.resolve(
        new Response(`data: ${JSON.stringify(frame(0, 'run.paused', creditReason))}\n\n`),
      ),
    );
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
        openRuntimeStream: opened,
      }),
      { delete: async () => undefined, load: async () => binding, save: async () => undefined },
    );
    const seen: string[] = [];

    await new RuntimeEventStreamService(transport).follow(
      RUN_ID,
      { beginModelTurn: vi.fn(), dispatch: vi.fn(), hasActiveRun: () => true },
      {
        onEvent: (event) => {
          seen.push(event.type);
        },
      },
      new AbortController().signal,
    );

    expect(seen).toEqual(['run.paused']);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('ends the headless event stream with no reconnect', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(
        new Response(`data: ${JSON.stringify(frame(1, 'run.paused', creditReason))}\n\n`),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const sleep = vi.fn(() => Promise.resolve());
    try {
      const seen: string[] = [];
      for await (const event of readRuntimeEvents({
        baseUrl: 'https://claw.test/api/v1',
        token: 't',
        run: { runId: RUN_ID, generation: 'g', threadId: 'thread-id-0001' },
        retry: { sleep },
      })) {
        seen.push(event.type);
      }

      expect(seen).toEqual(['run.paused']);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ends an SDK run as failed, with the credit reason and its code', async () => {
    const events: HeadlessStreamEvent[] = [{ type: 'run.paused', payload: creditReason }];
    const transport: RuntimeTransportPort = {
      signIn: async () => Promise.resolve('t'),
      createThread: async () => Promise.resolve('thread-new'),
      startRun: async () => Promise.resolve({ runId: 'run-1', generation: 'gen-1' }),
      submitResult: async () => Promise.resolve({}),
      events: async function* stream() {
        for (const event of events) yield await Promise.resolve(event);
      },
    };

    const result = await createAgent({
      auth: { token: 'token-under-test' },
      workspaceRoot: process.cwd(),
      transport,
      backendUrl: 'https://claw-ai.co/api/v1',
    }).run('go', { autoContinue: 3 });

    expect(result.outcome).toBe('failed');
    expect(result.exitCode).toBe(1);
    expect(result.terminalEvent).toBe('run.paused');
    expect(result.limitCode).toBe('PAYG_CREDIT_EXHAUSTED');
    expect(result.error).toContain('credit is used up (PAYG_CREDIT_EXHAUSTED)');
    expect(result.error).toContain('https://claw-ai.co/billing');
    expect(result.continuations ?? 0).toBe(0);
  });

  it('lets a configured fallback model take over on a spent credit, as run.failed does', () => {
    expect(isRateLimitedTerminal({ type: 'run.paused', payload: creditReason })).toBe(true);
    expect(isRateLimitedFailure(frame(1, 'run.paused', creditReason))).toBe(true);
  });

  it.each(['QUOTA_DAILY_EXCEEDED', 'QUOTA_WEEKLY_EXCEEDED', 'PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED'])(
    'never switches model for %s: the allowance is the account’s',
    (code) => {
      const payload = { reason: { code, message: 'rate limit 429' } };

      expect(isRateLimitedTerminal({ type: 'run.failed', payload })).toBe(false);
      expect(isRateLimitedFailure(frame(1, 'run.failed', payload))).toBe(false);
    },
  );
});
