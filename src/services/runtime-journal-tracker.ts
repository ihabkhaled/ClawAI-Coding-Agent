import { z } from 'zod';

import { withTimeout } from '../core/abort-race';
import {
  appendApprovalReceipt,
  appendJournalEventSequence,
  durableRunJournalSchema,
  type DurableRunJournal,
} from '../core/durable-run-journal';
import { planningInvocationRevision } from '../core/plan-revision';
import { parseToolInvocation } from '../core/runtime/runtime-tool-contracts';
import {
  JOURNAL_SAVE_TIMEOUT_MESSAGE,
  JOURNAL_SAVE_TIMEOUT_MS,
} from '../core/stop-grace.constants';

import type { ApprovalReceipt, ApprovalReceiptSink } from '../core/run-approval-receipt.types';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';

interface RuntimeJournalStorage {
  save(candidate: unknown): Promise<void>;
}

type RuntimeJournalStart = Pick<
  DurableRunJournal,
  | 'runId'
  | 'threadId'
  | 'goal'
  | 'policySnapshotHash'
  | 'capabilitySnapshotHash'
  | 'fingerprints'
  | 'budget'
  | 'createdAt'
  | 'recovery'
  | 'agentMode'
>;

const budgetCheckpointSchema = z.object({
  limits: z.record(z.string(), z.number()),
  usage: z.object({
    modelTurns: z.number().int().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    toolRounds: z.number().int().nonnegative(),
    repairAttempts: z.number().int().nonnegative(),
    outputBytes: z.number().int().nonnegative(),
    toolResultBytes: z.number().int().nonnegative(),
  }),
});

const readOperations = new Set([
  'stat',
  'list',
  'glob',
  'search',
  'read',
  'status',
  'diff',
  'log',
  'blame',
  'inspect',
  'snapshot',
  'discover',
]);

/** Folds a requested tool call into the journal that must survive a restart. */
function requestedInvocation(
  journal: DurableRunJournal,
  invocation: ReturnType<typeof parseToolInvocation>,
): DurableRunJournal {
  let next = journal;
  // The plan a run is working against is durable state: resuming has to put
  // the run back on the same revision, not whichever one is bound now.
  if (invocation.toolName === 'workspace.planning') {
    const revision = planningInvocationRevision(invocation.operation, invocation.arguments);
    if (revision !== undefined) next = { ...next, planRevision: revision };
  }
  if (next.invocations.some(({ invocationId }) => invocationId === invocation.invocationId))
    return next;
  return {
    ...next,
    invocations: [
      ...next.invocations,
      {
        invocationId: invocation.invocationId,
        idempotencyKey: invocation.idempotencyKey,
        repeatability: readOperations.has(invocation.operation) ? 'idempotent' : 'non-repeatable',
        effectState: 'prepared',
      },
    ],
  };
}

export class RuntimeJournalTracker implements ApprovalReceiptSink {
  private journal: DurableRunJournal | undefined;
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly storage: RuntimeJournalStorage) {}

  async start(input: RuntimeJournalStart): Promise<void> {
    this.journal = durableRunJournalSchema.parse({
      ...input,
      schemaVersion: 1,
      lifecycle: 'resumable',
      invocations: [],
      fileTransactionIds: [],
      processHandles: [],
      serviceHandles: [],
      evidenceReferences: [],
      labels: [],
      pinned: false,
      lastEventSequence: -1,
      updatedAt: input.createdAt,
    });
    await this.persist(this.journal);
  }

  resume(journal: DurableRunJournal): void {
    if (this.journal !== undefined) throw new Error('Runtime journal is already attached');
    this.journal = durableRunJournalSchema.parse(journal);
  }

  async record(event: RuntimeEvent): Promise<void> {
    const journal = this.requireJournal();
    if (event.runId !== journal.runId)
      throw new Error('Runtime journal event changed run identity');
    if (event.sequence <= journal.lastEventSequence) return;
    let next = appendJournalEventSequence(journal, event.sequence);
    if (event.type === 'tool.requested') {
      next = requestedInvocation(next, parseToolInvocation(event.payload.invocation));
    } else if (event.type.startsWith('tool.')) {
      next = this.updateInvocation(next, event);
    }
    if (event.type === 'run.completed') next = { ...next, lifecycle: 'completed' };
    if (event.type === 'run.cancelled') next = { ...next, lifecycle: 'cancelled' };
    // `run.paused` is a credit refusal and `run.blocked` a denied tool. Both end
    // the run on the server: there is nothing to resume.
    if (['run.failed', 'run.paused', 'run.blocked'].includes(event.type)) {
      next = { ...next, lifecycle: 'needs-revalidation' };
    }
    if (event.type === 'run.budget.updated' && next.recovery !== undefined) {
      const checkpoint = budgetCheckpointSchema.parse(event.payload);
      next = {
        ...next,
        recovery: {
          ...next.recovery,
          budgetState: { ...next.recovery.budgetState, usage: checkpoint.usage },
        },
      };
    }
    this.journal = next;
    await this.persist(next);
  }

  /**
   * Appends what the user decided. A record only. If the save fails this
   * rejects, and the receipt stays in memory for the next save to carry.
   */
  async recordApprovalReceipt(receipt: ApprovalReceipt): Promise<void> {
    const next = appendApprovalReceipt(this.requireJournal(), receipt);
    this.journal = next;
    await this.persist(next);
  }

  /** Saves land in the order made, so a slow earlier one cannot overwrite a later one. */
  private persist(journal: DurableRunJournal): Promise<void> {
    // Bounded: one hung save would otherwise block every later one.
    const write = this.writes.then(async () => {
      const save = this.storage.save(journal);
      try {
        await withTimeout(save, JOURNAL_SAVE_TIMEOUT_MS, JOURNAL_SAVE_TIMEOUT_MESSAGE);
      } catch (error: unknown) {
        this.repairAfter(save, journal);
        throw error;
      }
    });
    this.writes = write.catch(() => undefined);
    return write;
  }

  /** An abandoned save that lands late may have covered a newer journal: write the newest again. */
  private repairAfter(save: Promise<void>, stale: DurableRunJournal): void {
    void save.then(
      async () => {
        const latest = this.journal;
        if (latest !== undefined && latest !== stale) {
          await this.persist(latest).catch(() => undefined);
        }
      },
      () => undefined,
    );
  }

  private updateInvocation(journal: DurableRunJournal, event: RuntimeEvent): DurableRunJournal {
    const invocationId = event.correlation?.invocationId;
    if (invocationId === null || invocationId === undefined) return journal;
    const effectState =
      event.type === 'tool.started'
        ? 'executing'
        : event.type === 'tool.completed'
          ? 'committed'
          : event.type === 'tool.cancelled'
            ? 'cancelled'
            : 'failed';
    return {
      ...journal,
      invocations: journal.invocations.map((invocation) =>
        invocation.invocationId === invocationId ? { ...invocation, effectState } : invocation,
      ),
    };
  }

  private requireJournal(): DurableRunJournal {
    if (this.journal === undefined) throw new Error('Runtime journal has not started');
    return this.journal;
  }
}
