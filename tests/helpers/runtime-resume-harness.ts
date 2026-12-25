import { vi } from 'vitest';

import { ExtensionState, type ExtensionSnapshot } from '../../src/core/extension-state';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { safeRuntimeFixtureDefinition } from '../../src/infrastructure/safe-runtime-fixture-executor';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { recoverRuntimeStudio } from '../../src/services/runtime-studio-execution';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { LifecycleHookPort } from '../../src/services/lifecycle-hook.types';

export const RUN_ID = 'runtime:resumed-0001';
export const THREAD_ID = 'thread:resumed-0001';
export const resumeEpochs = { account: 1, workspace: 2, target: 3, policy: 4 };
const DIGEST = `sha256:${'a'.repeat(64)}`;

export const resumeBudget = {
  maxModelTurns: 10,
  maxToolCalls: 20,
  maxToolRounds: 20,
  maxRepairAttempts: 1,
  maxRuntimeMs: 60_000,
  maxOutputBytes: 1_048_576,
  maxToolResultBytes: 262_144,
};

export const unusedBudget = {
  modelTurns: 0,
  toolCalls: 0,
  toolRounds: 0,
  repairAttempts: 0,
  outputBytes: 0,
  toolResultBytes: 0,
};

/** One event shaped as the backend writes it: turn on the envelope, tool events correlated. */
export function backendEvent(
  sequence: number,
  type: string,
  payload: Record<string, unknown> = {},
  overrides: Partial<RuntimeEvent> = {},
): RuntimeEvent {
  const { turnId, invocationId } = payload;
  return {
    schemaVersion: '2.0',
    eventId: `evt:backend-${String(sequence)}`,
    runId: RUN_ID,
    sequence,
    timestamp: new Date(Date.UTC(2026, 10, 29, 10, 0, sequence)).toISOString(),
    type,
    visibility: 'user',
    sensitivity: 'sensitive-redacted',
    epochs: resumeEpochs,
    ...(typeof turnId === 'string' ? { turnId } : {}),
    ...(type.startsWith('tool.') && typeof invocationId === 'string'
      ? { correlation: { invocationId } }
      : {}),
    payload,
    ...overrides,
  };
}

export function invocationFor(name: string): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:${name}`,
    runId: RUN_ID,
    turnId: `turn:tool-${name}`,
    toolName: safeRuntimeFixtureDefinition.name,
    toolVersion: safeRuntimeFixtureDefinition.version,
    operation: 'read',
    arguments: {},
    targetId: 'target:fixture',
    epochs: resumeEpochs,
    idempotencyKey: `idempotency:${name}`,
    requestedAt: '2026-11-29T10:00:00.000Z',
  };
}

export function toolRequested(sequence: number, name: string): RuntimeEvent {
  const invocation = invocationFor(name);
  return backendEvent(sequence, 'tool.requested', {
    invocationId: invocation.invocationId,
    invocation,
    operation: invocation.operation,
    toolName: invocation.toolName,
  });
}

export function toolStarted(sequence: number, name: string): RuntimeEvent {
  return backendEvent(sequence, 'tool.started', { invocationId: `invocation:${name}` });
}

export function toolCompleted(sequence: number, name: string): RuntimeEvent {
  return backendEvent(sequence, 'tool.completed', {
    invocationId: `invocation:${name}`,
    status: 'succeeded',
    receipt: {
      durationMs: 1,
      outputBytes: 1,
      receiptId: `receipt:${name}`,
      redactionApplied: false,
      truncated: false,
    },
  });
}

export function journaledInvocation(
  name: string,
  effectState: DurableRunJournal['invocations'][number]['effectState'],
): DurableRunJournal['invocations'][number] {
  return {
    invocationId: `invocation:${name}`,
    idempotencyKey: `idempotency:${name}`,
    repeatability: 'idempotent',
    effectState,
  };
}

export function resumableJournal(
  lastEventSequence: number,
  invocations: DurableRunJournal['invocations'] = [],
): DurableRunJournal {
  return {
    schemaVersion: 1,
    runId: RUN_ID,
    threadId: THREAD_ID,
    lifecycle: 'resumable',
    goal: 'Finish the task.',
    policySnapshotHash: DIGEST,
    capabilitySnapshotHash: DIGEST,
    fingerprints: {
      account: 'account:one',
      workspace: 'workspace:one',
      target: 'target:one',
      policy: 'policy:one',
      files: DIGEST,
      gitHead: 'abc123',
    },
    invocations,
    fileTransactionIds: [],
    processHandles: [],
    serviceHandles: [],
    budget: resumeBudget,
    evidenceReferences: [],
    labels: [],
    pinned: false,
    lastEventSequence,
    createdAt: '2026-11-29T10:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
    recovery: {
      version: 1,
      start: {
        turnId: 'turn:first-0001',
        clientRequestId: 'request:resumed-0001',
        idempotencyKey: 'request:resumed-0001',
        manifestHash: DIGEST,
        toolCatalogHash: DIGEST,
        provider: 'AUTO',
        model: 'AUTO',
        epochs: resumeEpochs,
        definitions: [safeRuntimeFixtureDefinition],
      },
      budgetState: { budget: resumeBudget, startedAtMs: Date.now(), usage: unusedBudget },
    },
  };
}

/** The panel state of a window that has just opened. */
export function newWindowState(): ExtensionState {
  return new ExtensionState({ runtime: createRuntimeSnapshot() } as unknown as ExtensionSnapshot);
}

export interface ResumeScript {
  /** What the backend replays after the cursor. */
  readonly replay: readonly RuntimeEvent[];
  /** What it appends once the tool result arrives. */
  readonly afterResult?: readonly RuntimeEvent[];
  readonly state?: ExtensionState;
  readonly hooks?: LifecycleHookPort;
}

export function resumeHost(script: ResumeScript) {
  const encoder = new TextEncoder();
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  const send = (events: readonly RuntimeEvent[]): void => {
    for (const candidate of events) {
      stream?.enqueue(encoder.encode(`data: ${JSON.stringify(candidate)}\n\n`));
    }
  };
  const backend = {
    startRuntime: vi.fn(),
    steerRuntime: vi.fn(),
    cancelRuntime: vi.fn(async () => ({}) as never),
    submitRuntimeResult: vi.fn(async () => {
      send(script.afterResult ?? []);
      return {} as never;
    }),
    openRuntimeStream: vi.fn(async (_binding: unknown, _after: number, _signal: AbortSignal) => {
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          stream = controller;
          send(script.replay);
        },
      });
      return new Response(body);
    }),
  };
  const binding = {
    threadId: THREAD_ID,
    runId: RUN_ID,
    generation: 'generation:resumed-0001',
    epochs: resumeEpochs,
  };
  const transport = new BackendRuntimeTransport(() => backend, {
    load: async () => binding,
    save: async () => undefined,
    delete: async () => undefined,
  });
  const execute = vi.fn(async () => ({ modelText: 'Done.', structured: { files: 1 } }));
  const panel: RuntimeEvent[] = [];
  const saved: DurableRunJournal[] = [];
  const state = script.state ?? newWindowState();
  const dependencies = {
    input: {
      prompt: 'runtime recovery',
      threadId: 'runtime recovery',
      requestId: 'runtime-recovery:0001',
      signal: new AbortController().signal,
      onEvent: (candidate: RuntimeEvent) => panel.push(candidate),
    },
    manifest: { capabilities: [] },
    epochs: resumeEpochs,
    policy: {
      evaluate: async () => ({ code: 'ALLOW', decision: 'allow' as const, message: 'Allowed.' }),
    },
    ...(script.hooks === undefined ? {} : { hooks: script.hooks }),
    transport,
    stream: new RuntimeEventStreamService(transport),
    journals: {
      save: async (candidate: DurableRunJournal) => {
        saved.push(candidate);
      },
    },
    state,
    configuration: () => ({ effortMode: 'ULTRA', agentMode: 'AUTO', permissionMode: 'ASK' }),
    targetRouter: () => ({ execute }),
    setActive: () => undefined,
    restore: () => undefined,
    releaseApprovals: () => undefined,
  };
  return {
    backend,
    execute,
    panel,
    saved,
    state,
    recover: (journal: DurableRunJournal) =>
      recoverRuntimeStudio(dependencies as never, journal, binding),
  };
}
