import { z } from 'zod';

import { ROUTING_MODES } from './configuration';
import { MAX_APPROVAL_RECEIPTS_PER_RUN } from './run-approval-receipt.constants';
import { approvalReceiptSchema } from './run-approval-receipt.schema';
import { RUNTIME_START_LONG_PROMPT_CHARACTERS } from './runtime/runtime-chat-route.constants';
import { runBudgetSchema, toolDefinitionSchema } from './runtime/runtime-tool-contracts';

import type { ApprovalReceipt } from './run-approval-receipt.types';

const fingerprintSchema = z
  .object({
    account: z.string().min(1).max(500),
    workspace: z.string().min(1).max(500),
    target: z.string().min(1).max(500),
    policy: z.string().min(1).max(500),
    files: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
    gitHead: z.string().max(100),
  })
  .strict();

const invocationJournalSchema = z
  .object({
    invocationId: z.string().min(8).max(200),
    idempotencyKey: z.string().min(8).max(200),
    repeatability: z.enum(['idempotent', 'non-repeatable']),
    effectState: z.enum(['prepared', 'executing', 'committed', 'failed', 'cancelled']),
    receiptId: z.string().min(8).max(200).optional(),
  })
  .strict();

const budgetUsageSchema = z
  .object({
    modelTurns: z.number().int().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    toolRounds: z.number().int().nonnegative(),
    repairAttempts: z.number().int().nonnegative(),
    outputBytes: z.number().int().nonnegative(),
    toolResultBytes: z.number().int().nonnegative(),
  })
  .strict();

const recoveryCapsuleSchema = z
  .object({
    version: z.literal(1),
    start: z
      .object({
        turnId: z.string().min(8).max(200),
        clientRequestId: z.string().min(8).max(200),
        idempotencyKey: z.string().min(8).max(200),
        manifestHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
        toolCatalogHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
        provider: z.string().min(1).max(200),
        model: z.string().min(1).max(500),
        /** How the run was routed. Absent in older journals, where it is not known. */
        routingMode: z.enum(ROUTING_MODES).optional(),
        epochs: z
          .object({
            account: z.number().int().nonnegative(),
            workspace: z.number().int().nonnegative(),
            target: z.number().int().nonnegative(),
            policy: z.number().int().nonnegative(),
          })
          .strict(),
        definitions: z.array(toolDefinitionSchema).max(500),
      })
      .strict(),
    budgetState: z
      .object({
        budget: runBudgetSchema,
        startedAtMs: z.number().int().nonnegative(),
        usage: budgetUsageSchema,
      })
      .strict(),
  })
  .strict();

export const durableRunJournalSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: z.string().min(8).max(200),
    threadId: z.string().min(8).max(200),
    lifecycle: z.enum([
      'resumable',
      'needs-revalidation',
      'blocked-by-drift',
      'completed',
      'cancelled',
      'abandoned',
    ]),
    // The request itself, so it takes as much as the longest one a run start takes.
    goal: z.string().min(1).max(RUNTIME_START_LONG_PROMPT_CHARACTERS),
    planReference: z.string().max(4_096).optional(),
    /**
     * The mode the run started in, so resuming cannot silently widen it.
     * Optional because journals written before this existed have no answer,
     * and guessing one would be worse than deferring to the current setting.
     */
    agentMode: z.enum(['AUTO', 'PLAN']).optional(),
    /** The plan revision the run last asserted it was working against. */
    planRevision: z
      .string()
      .regex(/^sha256:[a-f0-9]{64}$/u)
      .optional(),
    taskGraphReference: z.string().max(4_096).optional(),
    policySnapshotHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
    capabilitySnapshotHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
    fingerprints: fingerprintSchema,
    invocations: z.array(invocationJournalSchema).max(100_000),
    fileTransactionIds: z.array(z.string().min(8).max(200)).max(100_000),
    processHandles: z.array(z.string().min(8).max(200)).max(10_000),
    serviceHandles: z.array(z.string().min(8).max(200)).max(10_000),
    budget: z.record(z.string().min(1).max(100), z.number().nonnegative()),
    evidenceReferences: z.array(z.string().min(1).max(4_096)).max(100_000),
    compactedContext: z
      .object({
        summary: z.string().max(200_000),
        sourceLinks: z.array(z.string().min(1).max(4_096)).max(10_000),
        decisions: z.array(z.string().min(1).max(4_000)).max(10_000),
        unresolvedQuestions: z.array(z.string().min(1).max(4_000)).max(10_000),
        activeTaskIds: z.array(z.string().min(1).max(200)).max(10_000),
        estimatedTokens: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    /** What the agent said when it declared the run finished, if it did. */
    terminalReason: z.string().min(1).max(2_000).optional(),
    /**
     * What the user decided at each approval card. A record only: nothing reads
     * it to allow anything. Optional, as older journals have none.
     */
    approvalReceipts: z.array(approvalReceiptSchema).max(MAX_APPROVAL_RECEIPTS_PER_RUN).optional(),
    droppedApprovalReceipts: z.number().int().positive().optional(),
    labels: z.array(z.string().min(1).max(100)).max(100),
    pinned: z.boolean(),
    lastEventSequence: z.number().int().min(-1),
    recovery: recoveryCapsuleSchema.optional(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type DurableRunJournal = z.infer<typeof durableRunJournalSchema>;

export interface ResumeValidation {
  readonly lifecycle: DurableRunJournal['lifecycle'];
  readonly reasons: readonly string[];
  readonly requiresApproval: boolean;
  readonly requiresReplan: boolean;
}

export function validateRunResume(
  journal: DurableRunJournal,
  current: z.infer<typeof fingerprintSchema>,
  liveHandles: { readonly processes: ReadonlySet<string>; readonly services: ReadonlySet<string> },
): ResumeValidation {
  if (['completed', 'cancelled', 'abandoned'].includes(journal.lifecycle)) {
    return {
      lifecycle: journal.lifecycle,
      reasons: ['Run is terminal'],
      requiresApproval: false,
      requiresReplan: false,
    };
  }
  const reasons: string[] = [];
  if (journal.fingerprints.account !== current.account) reasons.push('account');
  if (journal.fingerprints.workspace !== current.workspace) reasons.push('workspace');
  if (journal.fingerprints.target !== current.target) reasons.push('target');
  if (journal.fingerprints.policy !== current.policy) reasons.push('policy');
  if (journal.fingerprints.files !== current.files) reasons.push('files');
  if (journal.fingerprints.gitHead !== current.gitHead) reasons.push('git-head');
  if (journal.processHandles.some((handle) => !liveHandles.processes.has(handle)))
    reasons.push('process-loss');
  if (journal.serviceHandles.some((handle) => !liveHandles.services.has(handle)))
    reasons.push('service-loss');
  const uncertainEffect = journal.invocations.some(
    ({ effectState, repeatability }) =>
      effectState === 'executing' && repeatability === 'non-repeatable',
  );
  if (uncertainEffect) reasons.push('uncertain-non-repeatable-effect');
  return {
    lifecycle: reasons.length === 0 ? 'resumable' : 'blocked-by-drift',
    reasons,
    requiresApproval: reasons.some((reason) => ['account', 'target', 'policy'].includes(reason)),
    requiresReplan: reasons.some((reason) =>
      ['workspace', 'files', 'git-head', 'uncertain-non-repeatable-effect'].includes(reason),
    ),
  };
}

/**
 * Whether the journal ends in the middle of a tool call: requested or started,
 * with no recorded ending. What such a call did is unknown, so it is never run
 * again. A run that already failed was reported as failed and is not counted.
 */
export function wasInterruptedMidCall(journal: DurableRunJournal): boolean {
  if (journal.lifecycle !== 'resumable' && journal.lifecycle !== 'blocked-by-drift') return false;
  return journal.invocations.some(
    ({ effectState }) => effectState === 'prepared' || effectState === 'executing',
  );
}

export function appendApprovalReceipt(
  journal: DurableRunJournal,
  candidate: ApprovalReceipt,
): DurableRunJournal {
  // Parsed before it joins: one bad receipt would make every later save of this journal fail.
  const receipt = approvalReceiptSchema.parse(candidate);
  const all = [...(journal.approvalReceipts ?? []), receipt];
  const overflow = Math.max(0, all.length - MAX_APPROVAL_RECEIPTS_PER_RUN);
  const dropped = (journal.droppedApprovalReceipts ?? 0) + overflow;
  return {
    ...journal,
    approvalReceipts: all.slice(overflow),
    ...(dropped === 0 ? {} : { droppedApprovalReceipts: dropped }),
    updatedAt: new Date().toISOString(),
  };
}

/** What a tool call may write on a run the host can resume: notes a resume never reads. */
function journalNotes(candidate: DurableRunJournal): Partial<DurableRunJournal> {
  const { compactedContext, planReference, planRevision, taskGraphReference } = candidate;
  return {
    labels: candidate.labels,
    pinned: candidate.pinned,
    evidenceReferences: candidate.evidenceReferences,
    ...(compactedContext === undefined ? {} : { compactedContext }),
    ...(planReference === undefined ? {} : { planReference }),
    ...(planRevision === undefined ? {} : { planRevision }),
    ...(taskGraphReference === undefined ? {} : { taskGraphReference }),
  };
}

/**
 * What a tool call's save may change. A journal with a recovery capsule belongs
 * to the host: everything a resume trusts stays as stored, and only the notes are
 * taken. Any other journal is the model's, but it can never gain a capsule or
 * approval receipts, or change or erase stored receipts.
 */
export function withStoredHostRecords(
  candidate: DurableRunJournal,
  stored: DurableRunJournal | undefined,
): DurableRunJournal {
  if (stored?.recovery !== undefined) return { ...stored, ...journalNotes(candidate) };
  const next: DurableRunJournal = { ...candidate };
  delete next.approvalReceipts;
  delete next.droppedApprovalReceipts;
  delete next.recovery;
  if (stored?.approvalReceipts !== undefined) next.approvalReceipts = stored.approvalReceipts;
  if (stored?.droppedApprovalReceipts !== undefined) {
    next.droppedApprovalReceipts = stored.droppedApprovalReceipts;
  }
  return next;
}

export function appendJournalEventSequence(
  journal: DurableRunJournal,
  sequence: number,
): DurableRunJournal {
  if (sequence <= journal.lastEventSequence) return journal;
  return { ...journal, lastEventSequence: sequence, updatedAt: new Date().toISOString() };
}
