import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { appendApprovalReceipt, durableRunJournalSchema } from '../../src/core/durable-run-journal';
import {
  APPROVAL_CAPABILITY_TTL_MS,
  MAX_APPROVAL_RECEIPTS_PER_RUN,
  POLICY_MAX_PENDING_CAPABILITIES,
} from '../../src/core/run-approval-receipt.constants';
import { approvalReceiptSchema } from '../../src/core/run-approval-receipt.schema';
import {
  RunJournalToolExecutor,
  runJournalToolDefinition,
} from '../../src/infrastructure/run-journal-tool-executor';
import { RunJournalService } from '../../src/services/run-journal-service';
import { RuntimeJournalTracker } from '../../src/services/runtime-journal-tracker';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';
import type { PolicyRequest, ProjectPolicy } from '../../src/core/policy-v2';
import type {
  ApprovalReceipt,
  ApprovalReceiptFailure,
} from '../../src/core/run-approval-receipt.types';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const hash = `sha256:${'a'.repeat(64)}`;
/** Stands for file content, a prompt or a path inside the call's arguments. */
const ARGUMENT_TEXT = 'ARGUMENT-TEXT-THAT-MUST-NOT-BE-STORED';

/** A journal exactly as a build before receipts wrote it. */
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

function receipt(index: number): ApprovalReceipt {
  return {
    invocationRunId: oldJournal.runId,
    invocationId: `invocation:receipt-${String(index)}`,
    invocationHash: hash,
    toolName: 'workspace.git',
    operation: 'commit',
    decision: 'denied',
    decidedBy: 'user',
    decidedAt: '2026-11-29T10:00:00.000Z',
  };
}

function invocation(operation = 'commit', toolName = 'workspace.git'): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:${toolName}:${operation}`,
    runId: oldJournal.runId,
    turnId: 'turn:receipt-test',
    toolName,
    toolVersion: '2.0.0',
    operation,
    arguments: { message: ARGUMENT_TEXT, path: `private/${ARGUMENT_TEXT}.txt` },
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: `idempotency:${toolName}:${operation}`,
    requestedAt: '2026-11-29T10:00:00.000Z',
  };
}

type Approve = (request: PolicyRequest, signal?: AbortSignal) => Promise<boolean>;

function adapter(
  approve: Approve,
  policy: Partial<ProjectPolicy> = {},
  mode: 'MANUAL' | 'AUTONOMOUS_SCOPED' = 'MANUAL',
  ownerRun?: (runId: string) => string,
): RuntimePolicyV2Adapter {
  return new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => mode,
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve,
      ...(ownerRun === undefined ? {} : { ownerRun }),
    },
    {
      load: async () => ({
        deniedEffects: [],
        maximumRisk: 'R4',
        requireApproval: [],
        rules: [],
        ...policy,
      }),
    },
  );
}

function recording(subject: RuntimePolicyV2Adapter) {
  const written: ApprovalReceipt[] = [];
  const failures: ApprovalReceiptFailure[] = [];
  const stop = subject.recordApprovalsIn(
    {
      recordApprovalReceipt: async (entry) => {
        written.push(entry);
      },
    },
    (failure) => failures.push(failure),
  );
  return { written, failures, stop };
}

describe('approval receipts in the durable journal', () => {
  it("saves a helper agent's answer in the journal of the conversation that started it", async () => {
    const helper = { ...invocation('workspace.git', 'commit'), runId: 'runtime:helper-1' };
    const subject = adapter(
      async () => true,
      {},
      'MANUAL',
      (runId) => (runId === helper.runId ? 'runtime:first' : runId),
    );
    const journals: Record<string, ApprovalReceipt[]> = { first: [], second: [] };
    for (const name of ['first', 'second']) {
      subject.recordApprovalsIn(
        {
          recordApprovalReceipt: async (entry) => {
            journals[name]?.push(entry);
          },
        },
        () => undefined,
        `runtime:${name}`,
      );
    }
    await subject.evaluate(helper);
    expect(journals.first).toHaveLength(1);
    expect(journals.second).toHaveLength(0);
  });

  it('still loads a journal written without receipts, and appends the first one', async () => {
    const journals = journalService();
    await journals.save(oldJournal);
    const loaded = await journals.load(oldJournal.runId);
    expect(loaded).toEqual(oldJournal);

    const tracker = new RuntimeJournalTracker(journals);
    tracker.resume(oldJournal);
    await tracker.recordApprovalReceipt(receipt(0));

    const saved = await journals.load(oldJournal.runId);
    expect(saved?.approvalReceipts).toEqual([receipt(0)]);
    expect(saved).not.toHaveProperty('droppedApprovalReceipts');
  });

  it('keeps the newest receipts up to the bound and counts the rest', () => {
    let journal = oldJournal;
    for (let index = 0; index < MAX_APPROVAL_RECEIPTS_PER_RUN + 5; index += 1) {
      journal = appendApprovalReceipt(journal, receipt(index));
    }

    expect(journal.approvalReceipts).toHaveLength(MAX_APPROVAL_RECEIPTS_PER_RUN);
    expect(journal.approvalReceipts?.[0]).toEqual(receipt(5));
    expect(journal.droppedApprovalReceipts).toBe(5);
    expect(() => durableRunJournalSchema.parse(journal)).not.toThrow();
    expect(() =>
      durableRunJournalSchema.parse({
        ...journal,
        approvalReceipts: [...(journal.approvalReceipts ?? []), receipt(999)],
      }),
    ).toThrow();
  });

  it.each([
    ['arguments', { ...receipt(0), arguments: { message: ARGUMENT_TEXT } }],
    ['a capability token', { ...receipt(0), token: 'x'.repeat(40) }],
    ['a signing secret', { ...receipt(0), secret: 'x'.repeat(40) }],
    ['an expiry on a denial', { ...receipt(0), expiresAt: '2026-11-29T10:02:00.000Z' }],
    ['no expiry on an approval', { ...receipt(0), decision: 'approved' }],
    ['another decider', { ...receipt(0), decidedBy: 'model' }],
  ])('refuses a receipt carrying %s', (_label, candidate) => {
    expect(approvalReceiptSchema.safeParse(candidate).success).toBe(false);
  });

  it('refuses a bad receipt without spoiling the journal for later saves', async () => {
    const journals = journalService();
    const tracker = new RuntimeJournalTracker(journals);
    tracker.resume(oldJournal);

    await expect(
      tracker.recordApprovalReceipt({ ...receipt(0), toolName: 'x'.repeat(81) }),
    ).rejects.toThrow();
    await tracker.recordApprovalReceipt(receipt(1));

    expect((await journals.load(oldJournal.runId))?.approvalReceipts).toEqual([receipt(1)]);
  });

  it('lands saves in the order made, so a slow save cannot erase a later receipt', async () => {
    const landed: number[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let calls = 0;
    const tracker = new RuntimeJournalTracker({
      save: async (candidate) => {
        calls += 1;
        if (calls === 1) await firstHeld;
        landed.push((candidate as DurableRunJournal).approvalReceipts?.length ?? 0);
      },
    });
    tracker.resume(oldJournal);

    const first = tracker.recordApprovalReceipt(receipt(0));
    const second = tracker.recordApprovalReceipt(receipt(1));
    await new Promise((resolve) => setImmediate(resolve));
    expect(landed).toEqual([]);
    releaseFirst();
    await Promise.all([first, second]);

    expect(landed).toEqual([1, 2]);
  });

  it('carries a receipt whose save failed into the next event save', async () => {
    const saved: DurableRunJournal[] = [];
    const save = vi.fn(async (candidate: unknown) => {
      saved.push(candidate as DurableRunJournal);
    });
    save.mockRejectedValueOnce(new Error('disk full'));
    const tracker = new RuntimeJournalTracker({ save });
    tracker.resume(oldJournal);

    await expect(tracker.recordApprovalReceipt(receipt(0))).rejects.toThrow('disk full');
    await tracker.record({
      runId: oldJournal.runId,
      sequence: 0,
      type: 'run.completed',
      payload: {},
    } as unknown as RuntimeEvent);

    expect(saved.at(-1)?.approvalReceipts).toEqual([receipt(0)]);
    expect(saved.at(-1)?.lifecycle).toBe('completed');
  });

  it('does not let a journal tool call write or erase receipts', async () => {
    const journals = journalService();
    await journals.save(appendApprovalReceipt(oldJournal, receipt(0)));
    const executor = new RunJournalToolExecutor(journals);
    const save = (journal: unknown) =>
      executor.execute({
        ...invocation('save', runJournalToolDefinition.name),
        arguments: { journal: journal as never },
      });
    const forged: ApprovalReceipt = {
      ...receipt(7),
      decision: 'approved',
      expiresAt: '2026-11-29T10:02:00.000Z',
    };

    await save({ ...oldJournal, pinned: true, approvalReceipts: [forged] });
    const afterForgery = await journals.load(oldJournal.runId);
    await save(oldJournal);
    const afterErasure = await journals.load(oldJournal.runId);
    await save({ ...oldJournal, runId: 'runtime:never-stored', approvalReceipts: [forged] });

    expect(afterForgery?.pinned).toBe(true);
    expect(afterForgery?.approvalReceipts).toEqual([receipt(0)]);
    expect(afterErasure?.approvalReceipts).toEqual([receipt(0)]);
    expect(await journals.load('runtime:never-stored')).not.toHaveProperty('approvalReceipts');
  });
});

describe('approval receipts from the policy adapter', () => {
  it('records an approval with the hash and expiry, and nothing from the arguments', async () => {
    let asked: PolicyRequest | undefined;
    const subject = adapter(async (request) => {
      asked = request;
      return true;
    });
    const { written, failures } = recording(subject);
    const call = invocation();

    await expect(subject.evaluate(call)).resolves.toMatchObject({ decision: 'allow' });

    expect(written).toHaveLength(1);
    const [entry] = written;
    expect(Object.keys(entry ?? {}).sort()).toEqual([
      'argumentHash',
      'decidedAt',
      'decidedBy',
      'decision',
      'expiresAt',
      'invocationHash',
      'invocationId',
      'invocationRunId',
      'operation',
      'toolName',
    ]);
    expect(entry).toMatchObject({
      invocationId: call.invocationId,
      invocationRunId: call.runId,
      invocationHash: `sha256:${createHash('sha256').update(JSON.stringify(call)).digest('hex')}`,
      toolName: 'workspace.git',
      operation: 'commit',
      decision: 'approved',
      decidedBy: 'user',
    });
    expect(entry?.invocationHash).toBe(asked?.invocationHash);
    if (entry?.decision !== 'approved') throw new Error('expected an approval');
    expect(Date.parse(entry.expiresAt) - Date.parse(entry.decidedAt)).toBe(
      APPROVAL_CAPABILITY_TTL_MS,
    );
    expect(JSON.stringify(written)).not.toContain(ARGUMENT_TEXT);
    expect(() => approvalReceiptSchema.parse(entry)).not.toThrow();
    expect(failures).toEqual([]);
  });

  it('records a denial without an expiry', async () => {
    const subject = adapter(async () => false);
    const { written } = recording(subject);

    await expect(subject.evaluate(invocation())).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });

    expect(written).toEqual([expect.objectContaining({ decision: 'denied', decidedBy: 'user' })]);
    expect(written[0]).not.toHaveProperty('expiresAt');
  });

  it('records nothing when no card was shown', async () => {
    const approve = vi.fn(async () => true);
    const read = adapter(approve, {}, 'AUTONOMOUS_SCOPED');
    const refused = adapter(approve, { deniedEffects: ['local-mutation'] });
    const allowedByPolicy = recording(read);
    const deniedByPolicy = recording(refused);

    await expect(
      read.evaluate(invocation('diagnostics', 'workspace.intelligence')),
    ).resolves.toMatchObject({ decision: 'allow' });
    await expect(refused.evaluate(invocation())).resolves.toMatchObject({ decision: 'deny' });

    expect(approve).not.toHaveBeenCalled();
    expect([...allowedByPolicy.written, ...deniedByPolicy.written]).toEqual([]);
  });

  it('does not call a card withdrawn by an abort the user answer', async () => {
    const controller = new AbortController();
    const subject = adapter(async () => {
      controller.abort(new Error('Runtime run cancelled'));
      return false;
    });
    const { written } = recording(subject);

    await expect(subject.evaluate(invocation(), controller.signal)).resolves.toMatchObject({
      decision: 'deny',
    });

    expect(written).toEqual([]);
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('disk full'))],
    [
      'throws at once',
      (): Promise<void> => {
        throw new Error('no journal');
      },
    ],
  ])('keeps the answer when the journal write %s', async (_label, recordApprovalReceipt) => {
    for (const answer of [true, false]) {
      const subject = adapter(async () => answer);
      const failures: ApprovalReceiptFailure[] = [];
      subject.recordApprovalsIn({ recordApprovalReceipt }, (failure) => failures.push(failure));
      const call = invocation();

      await expect(subject.evaluate(call)).resolves.toMatchObject({
        decision: answer ? 'allow' : 'deny',
      });

      expect(failures).toEqual([
        {
          invocationRunId: call.runId,
          invocationId: call.invocationId,
          decision: answer ? 'approved' : 'denied',
        },
      ]);
      // The approval is as usable as ever: its capability is consumed once.
      expect(() => {
        subject.consumeCapability(call);
      }).not.toThrow();
    }
  });

  it('still consumes a normal capability once, leaving a second consume a harmless no-op', async () => {
    const subject = adapter(async () => true);
    const call = invocation();

    await expect(subject.evaluate(call)).resolves.toMatchObject({ decision: 'allow' });

    expect(() => {
      subject.consumeCapability(call);
    }).not.toThrow();
    // Already consumed and removed: a replay finds nothing pending, same as an
    // invocation that was never asked about at all.
    expect(() => {
      subject.consumeCapability(call);
    }).not.toThrow();
  });

  it('bounds how many approved-but-unconsumed capabilities it remembers, refusing an evicted one instead of growing forever', async () => {
    const subject = adapter(async () => true);
    const totalIssued = POLICY_MAX_PENDING_CAPABILITIES + 5;
    const calls: ToolInvocation[] = [];
    for (let index = 0; index < totalIssued; index += 1) {
      const call = {
        ...invocation(),
        invocationId: `invocation:bulk-${String(index)}`,
        idempotencyKey: `idempotency:bulk-${String(index)}`,
      };
      calls.push(call);
      await expect(subject.evaluate(call)).resolves.toMatchObject({ decision: 'allow' });
    }

    const oldest = calls[0];
    const newest = calls[calls.length - 1];
    if (oldest === undefined || newest === undefined) throw new Error('expected both ends');

    // Evicted for bookkeeping, not silently treated as never approved: a
    // never-consumed capability pushed out by the cap must still be refused.
    expect(() => {
      subject.consumeCapability(oldest);
    }).toThrow(/too long ago to still be trusted/);
    // The map stayed bounded: the newest capability is still the one remembered.
    expect(() => {
      subject.consumeCapability(newest);
    }).not.toThrow();
  });

  it('keeps a denial a denial even when reporting the failed write throws too', async () => {
    const subject = adapter(async () => false);
    subject.recordApprovalsIn(
      { recordApprovalReceipt: () => Promise.reject(new Error('disk full')) },
      () => {
        throw new Error('channel disposed');
      },
    );

    await expect(subject.evaluate(invocation())).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });
  });

  it('writes nothing once stopped, and an old stop leaves a newer journal attached', async () => {
    const subject = adapter(async () => true);
    const first = recording(subject);
    const second = recording(subject);
    first.stop();
    await subject.evaluate(invocation('commit'));
    second.stop();
    await subject.evaluate(invocation('merge'));

    expect(first.written).toEqual([]);
    expect(second.written.map((entry) => entry.operation)).toEqual(['commit']);
  });

  it('never grants from a receipt: the same call is put to the user again', async () => {
    const approve = vi.fn<Approve>(async () => true);
    const subject = adapter(approve);
    const journals = journalService();
    const tracker = new RuntimeJournalTracker(journals);
    tracker.resume(oldJournal);
    subject.recordApprovalsIn(tracker, () => undefined);
    await subject.evaluate(invocation());
    approve.mockResolvedValue(false);

    await expect(subject.evaluate(invocation())).resolves.toMatchObject({ decision: 'deny' });

    expect(approve).toHaveBeenCalledTimes(2);
    expect(
      (await journals.load(oldJournal.runId))?.approvalReceipts?.map((entry) => entry.decision),
    ).toEqual(['approved', 'denied']);
  });

  it('is read by no source file but the journal that stores it', () => {
    const root = fileURLToPath(new URL('../../src/', import.meta.url));
    const mentions = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.ts'))
      .filter((path) => /\bapprovalReceipts\b/u.test(readFileSync(`${root}${path}`, 'utf8')))
      .map((path) => path.replaceAll('\\', '/'));

    expect(mentions).toEqual(['core/durable-run-journal.ts']);
  });
});
