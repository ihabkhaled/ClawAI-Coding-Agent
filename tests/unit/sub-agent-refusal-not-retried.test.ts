import { describe, expect, it, vi } from 'vitest';

import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import {
  RuntimeSubAgentExecutor,
  type RuntimeSubAgentDependencies,
} from '../../src/services/runtime-sub-agent-executor';
import { subAgentEpochs, subAgentTask } from '../helpers/sub-agent';

import type { BackendClient } from '../../src/backend/backend-client';
import type { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';

const TURN_ID = 'turn:subagent-refusal';

function toolRequestedFrame(runId: string, sequence: number): string {
  const invocation = {
    schemaVersion: '2.0',
    invocationId: `invocation:refusal-${String(sequence)}`,
    runId,
    turnId: `${TURN_ID}-${String(sequence)}`,
    toolName: 'workspace.files',
    toolVersion: '1.0.0',
    operation: 'read',
    arguments: { path: `src/${String(sequence)}.ts` },
    targetId: 'target:workspace-root',
    epochs: subAgentEpochs,
    idempotencyKey: `idempotency:refusal-${String(sequence)}`,
    requestedAt: '2026-08-02T12:00:00.000Z',
  };
  return frame(runId, sequence, 'tool.requested', {
    invocation,
    invocationId: invocation.invocationId,
  });
}

function frame(
  runId: string,
  sequence: number,
  type: string,
  payload: Record<string, unknown>,
): string {
  return `data: ${JSON.stringify({
    schemaVersion: '2.0',
    eventId: `event:backend-${String(sequence)}`,
    runId,
    sequence,
    timestamp: '2026-08-02T12:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'workspace',
    epochs: subAgentEpochs,
    payload,
  })}\n\n`;
}

/**
 * A stream that behaves like the backend: the next frame is sent only after the
 * result of the one before it was submitted.
 */
function backendStream(frames: readonly string[]) {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let sent = 0;
  const sendNext = (): void => {
    const next = frames[sent];
    if (next === undefined) return;
    sent += 1;
    controller?.enqueue(encoder.encode(next));
  };
  return {
    open: () => {
      const body = new ReadableStream<Uint8Array>({
        start: (opened) => {
          controller = opened;
          sendNext();
        },
      });
      return new Response(body);
    },
    // After the caller has published what the result did to its own run.
    resultSubmitted: () => {
      setTimeout(sendNext, 0);
    },
  };
}

/**
 * The real follow loop and the real nested run service. Only the backend is
 * faked: it answers a denied tool result by asking for the next tool, which is
 * what it does today (a denial is handed back to the model).
 */
function executor(
  decision: 'allow' | 'deny',
  frames: (runId: string) => readonly string[],
  extra: Partial<RuntimeSubAgentDependencies> = {},
) {
  const starts: { carriers?: unknown }[] = [];
  const delegate = vi.fn(async () => ({ structured: { ok: true } }));
  let stream: ReturnType<typeof backendStream> | undefined;
  const transport = {
    cancel: async () => undefined,
    openStream: async (runId: string) => {
      stream = backendStream(frames(runId));
      return stream.open();
    },
    release: async () => undefined,
    start: async (input: { runId: string; carriers?: unknown }) => {
      starts.push(input);
      return { runId: input.runId };
    },
    steer: async () => undefined,
    submitResult: async () => {
      stream?.resultSubmitted();
    },
  } as unknown as BackendRuntimeTransport;
  let board = { notes: [], sequence: 0 };
  let mailbox = { addresses: [], messages: [], sequence: 0 };
  const service = new RuntimeSubAgentExecutor({
    ...extra,
    fileAgents: async () => ({ unreadable: false, agents: [], problems: [] }),
    backend: () =>
      ({ createThread: async () => ({ id: 'thread:subagent' }) }) as unknown as BackendClient,
    currentEpochs: () => subAgentEpochs,
    definitions: () => [
      {
        schemaVersion: '2.0',
        name: 'workspace.files',
        version: '1.0.0',
        description: 'Files in the workspace.',
        operations: ['read'],
        riskClasses: ['inspect'],
        targetIds: ['target:workspace-root'],
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: { path: { type: 'string' } },
        },
      },
    ],
    executor: { execute: delegate },
    policy: {
      evaluate: async () => ({
        decision,
        code: decision === 'deny' ? 'USER_DENIED' : 'OK',
        message: decision === 'deny' ? 'The user denied this effect.' : 'Allowed',
      }),
    },
    stream: new RuntimeEventStreamService(transport),
    transport,
    subAgentPresets: async () => [],
    parentContext: () => ({ goal: '', decisions: [], findings: [] }) as never,
    board: {
      read: () => board,
      write: (next) => {
        board = next as never;
      },
    },
    mailbox: {
      read: () => mailbox as never,
      write: (next) => {
        mailbox = next as never;
      },
    },
  });
  return { service, delegate, starts };
}

const base = subAgentTask('inspect-code', [], [], 'explorer');
// Enough model turns for a second tool request.
const task = { ...base, budget: { ...base.budget, maxTokens: 100_000 } };

describe('a refusal inside a nested run is never a retryable failure', () => {
  it('reports blocked when the user denied a tool and the backend asks for the next one', async () => {
    const { service, delegate } = executor('deny', (runId) => [
      toolRequestedFrame(runId, 1),
      toolRequestedFrame(runId, 2),
    ]);

    const outcome = await service.execute(task, () => [], new AbortController().signal);

    expect(delegate).not.toHaveBeenCalled();
    expect(outcome.status).toBe('blocked');
    expect(outcome.blocker).toMatch(/refus|denied/iu);
  });

  it('keeps the backend answer when the model finished after a denial', async () => {
    const { service } = executor('deny', (runId) => [
      toolRequestedFrame(runId, 1),
      frame(runId, 2, 'run.completed', {}),
    ]);

    const outcome = await service.execute(task, () => [], new AbortController().signal);

    expect(outcome.status).toBe('succeeded');
  });

  it('leaves an ordinary nested failure retryable, with its own reason', async () => {
    const { service } = executor('allow', (runId) => [
      toolRequestedFrame(runId, 1),
      frame(runId, 2, 'run.failed', { reason: { code: 'PROVIDER_BUSY', message: 'busy' } }),
    ]);

    const outcome = await service.execute(task, () => [], new AbortController().signal);

    expect(outcome.status).toBe('failed');
    expect(outcome.blocker).toBe('Nested runtime failed: busy (PROVIDER_BUSY)');
  });
});

describe('a nested run that asks for web research', () => {
  const done = (runId: string) => [frame(runId, 1, 'run.completed', {})];
  const run = async (extra: Partial<RuntimeSubAgentDependencies>) => {
    const { service, starts } = executor('allow', done, extra);
    await service.execute(task, () => [], new AbortController().signal);
    return starts[0];
  };

  it('names the conversation of the run that started it', async () => {
    const research = { researchMode: 'SEARCH', parentThreadId: 'thread:parent' } as const;

    expect((await run({ parentResearch: () => research }))?.carriers).toEqual(research);
  });

  it('names nothing when it asks for no research', async () => {
    expect((await run({ parentResearch: () => undefined }))?.carriers).toBeUndefined();
    expect((await run({}))?.carriers).toBeUndefined();
  });
});
