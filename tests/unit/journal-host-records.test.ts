import { describe, expect, it } from 'vitest';

import {
  RunJournalToolExecutor,
  runJournalToolDefinition,
} from '../../src/infrastructure/run-journal-tool-executor';
import { RunJournalService } from '../../src/services/run-journal-service';
import { subAgentInvocation } from '../helpers/sub-agent';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';

const hash = `sha256:${'a'.repeat(64)}`;

const oldJournal: DurableRunJournal = {
  schemaVersion: 1,
  runId: 'runtime:receipt-test',
  threadId: 'thread:receipt-test',
  lifecycle: 'resumable',
  goal: 'Commit the change',
  policySnapshotHash: hash,
  capabilitySnapshotHash: hash,
  fingerprints: {
    account: 'a',
    workspace: 'w',
    target: 't',
    policy: 'p',
    files: hash,
    gitHead: 'abc123',
  },
  invocations: [],
  fileTransactionIds: [],
  processHandles: [],
  serviceHandles: [],
  budget: {},
  evidenceReferences: [],
  labels: [],
  pinned: false,
  lastEventSequence: -1,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};

function journalService(): RunJournalService {
  const disk = new Map<string, string>();
  let key: Uint8Array | undefined;
  return new RunJournalService(
    {
      read: async (id) => disk.get(id),
      write: async (id, value) => {
        disk.set(id, value);
      },
      delete: async (id) => {
        disk.delete(id);
      },
      list: async () => [...disk.keys()],
    },
    {
      get: async () => key,
      set: async (value) => {
        key = value;
      },
    },
    () => false,
  );
}

const capsule = (routingMode: 'AUTO' | 'LOCAL_ONLY', model = 'AUTO') => ({
  version: 1 as const,
  start: {
    turnId: 'turn:capsule-0001',
    clientRequestId: 'request:capsule-0001',
    idempotencyKey: 'request:capsule-0001',
    manifestHash: hash,
    toolCatalogHash: hash,
    provider: model === 'AUTO' ? 'AUTO' : 'CLOUD',
    model,
    routingMode,
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    definitions: [],
  },
  budgetState: {
    budget: {
      maxModelTurns: 1,
      maxToolCalls: 1,
      maxToolRounds: 1,
      maxRepairAttempts: 1,
      maxRuntimeMs: 60_000,
      maxOutputBytes: 1_048_576,
      maxToolResultBytes: 262_144,
    },
    startedAtMs: 1,
    usage: {
      modelTurns: 0,
      toolCalls: 0,
      toolRounds: 0,
      repairAttempts: 0,
      outputBytes: 0,
      toolResultBytes: 0,
    },
  },
});

describe('the recovery capsule and a journal tool call', () => {
  it('cannot create, change or erase it', async () => {
    const journals = journalService();
    await journals.save({ ...oldJournal, recovery: capsule('LOCAL_ONLY') });
    const executor = new RunJournalToolExecutor(journals);
    const save = (journal: unknown) =>
      executor.execute(
        subAgentInvocation(runJournalToolDefinition.name, 'save', { journal: journal as never }),
      );

    await save({ ...oldJournal, recovery: capsule('AUTO', 'other') });
    const afterChange = await journals.load(oldJournal.runId);
    await save(oldJournal);
    const afterErasure = await journals.load(oldJournal.runId);
    await save({ ...oldJournal, runId: 'runtime:never-stored', recovery: capsule('AUTO') });

    expect(afterChange?.recovery).toEqual(capsule('LOCAL_ONLY'));
    expect(afterErasure?.recovery).toEqual(capsule('LOCAL_ONLY'));
    expect(await journals.load('runtime:never-stored')).not.toHaveProperty('recovery');
  });
});

describe('a journal of a run the host can resume', () => {
  const hosted: DurableRunJournal = {
    ...oldJournal,
    agentMode: 'PLAN',
    recovery: capsule('LOCAL_ONLY'),
  };
  const annotations = {
    labels: ['release'],
    pinned: true,
    evidenceReferences: ['evidence:note'],
    planReference: 'plan:one',
    planRevision: hash,
    taskGraphReference: 'graph:one',
    compactedContext: {
      summary: 'So far',
      sourceLinks: [],
      decisions: [],
      unresolvedQuestions: [],
      activeTaskIds: [],
      estimatedTokens: 1,
    },
  };

  async function saved(change: Record<string, unknown>) {
    const journals = journalService();
    await journals.save(hosted);
    await new RunJournalToolExecutor(journals).execute(
      subAgentInvocation(runJournalToolDefinition.name, 'save', {
        journal: { ...hosted, ...change } as never,
      }),
    );
    return journals.load(hosted.runId);
  }

  it.each([
    ['agentMode', 'AUTO'],
    ['agentMode', undefined],
    ['goal', 'Do something else'],
    ['threadId', 'thread:another'],
    ['lifecycle', 'completed'],
    ['lastEventSequence', 99],
    ['fingerprints', { ...oldJournal.fingerprints, files: `sha256:${'b'.repeat(64)}` }],
    [
      'invocations',
      [
        {
          invocationId: 'invocation:forged-0001',
          idempotencyKey: 'idempotency:forged-0001',
          repeatability: 'idempotent',
          effectState: 'committed',
        },
      ],
    ],
    ['processHandles', ['process:forged-0001']],
    ['serviceHandles', ['service:forged-0001']],
    ['fileTransactionIds', ['transaction:forged']],
    ['budget', { modelTurns: 1 }],
    ['policySnapshotHash', `sha256:${'b'.repeat(64)}`],
    ['capabilitySnapshotHash', `sha256:${'b'.repeat(64)}`],
    ['terminalReason', 'Done'],
    ['createdAt', '2030-01-01T00:00:00.000Z'],
    ['updatedAt', '2030-01-01T00:00:00.000Z'],
    ['recovery', capsule('AUTO', 'other')],
  ])('keeps its %s when a tool save says otherwise', async (field, value) => {
    await expect(saved({ [field]: value })).resolves.toEqual(hosted);
  });

  it('takes the notes a tool save adds, and keeps them when one leaves them out', async () => {
    await expect(saved(annotations)).resolves.toEqual({ ...hosted, ...annotations });
    await expect(saved({})).resolves.toEqual(hosted);
  });
});
