import { randomUUID } from 'node:crypto';

import { raceAbort } from '../core/abort-race';
import { resumeAgentMode } from '../core/agent-mode';
import { localRunEndings } from '../core/diagnostic-report-local-endings';
import { effortBudget } from '../core/effort-mode';
import { flagshipAdmission, withFlagshipRequirement } from '../core/flagship-admission';
import { outputStylePreamble } from '../core/output-style';
import { composePrompt } from '../core/prompt-composition';
import { RunTelemetryRecorder } from '../core/run-telemetry';
import { isRuntimeRunEnded } from '../core/runtime/runtime-event-reducer';
import { webText } from '../core/web-text';

import { startUnlessStopped } from './runtime-abandoned-start';
import { continueOnBudget } from './runtime-budget-continuation';
import { cancelOnAbort } from './runtime-cancel-on-abort';
import { RuntimeJournalTracker } from './runtime-journal-tracker';
import { RuntimeRunService } from './runtime-run-service';
import { executeWithModelFallback } from './runtime-studio-fallback';
import { endIdleRun, type RuntimeStudioOutcome } from './runtime-studio-idle-failure';
import { withKnowledge } from './runtime-studio-knowledge';
import { resumedRoute, startedRoutingMode } from './sub-agent-handover';
import { noteEarlierOutsideText } from './web-text-session';

import type { RuntimeCommandBinding } from '../backend/backend-client.types';
import type { AgentMode } from '../core/agent-mode.types';
import type { DurableRunJournal } from '../core/durable-run-journal';
import type { ExtensionState } from '../core/extension-state';
import type { ReadOutsideHistory } from '../core/outside-answer.types';
import type { ApprovalReceiptSink } from '../core/run-approval-receipt.types';
import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type { RuntimeConfiguration } from './configuration-service';
import type { FlagshipDeliveryService } from './flagship-delivery-service';
import type { LifecycleHookPort } from './lifecycle-hook.types';
import type { LocalObservabilityService } from './observability-service';
import type { RunJournalService } from './run-journal-service';
import type { ContinuationDependencies } from './runtime-budget-continuation.types';
import type { RuntimeEventStreamService } from './runtime-event-stream-service';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { RuntimeToolExecutorPort, RuntimeToolPolicyPort } from './runtime-tool-dispatcher';
import type { RuntimeToolRouter } from './runtime-tool-router';

type RestoredRequest = Pick<
  RuntimeStudioInput,
  'provider' | 'model' | 'carriers' | 'routeUnknown' | 'threadId'
>;

export interface RuntimeStudioExecutionDependencies extends ContinuationDependencies {
  readonly input: RuntimeStudioInput;
  readonly manifest: CapabilityManifest;
  readonly epochs: ToolInvocation['epochs'];
  readonly router: RuntimeToolRouter;
  readonly definitions?: readonly ToolDefinition[];
  readonly policy: RuntimeToolPolicyPort;
  /** Optional: a run with no configured hooks pays for nothing. */
  readonly hooks?: LifecycleHookPort;
  /** The one workspace folder's key, used when a file call names none. */
  readonly soleRootKey?: (() => string | undefined) | undefined;
  readonly transport: BackendRuntimeTransport;
  readonly stream: RuntimeEventStreamService;
  readonly observability: LocalObservabilityService;
  readonly journals: RunJournalService;
  readonly flagship: FlagshipDeliveryService;
  readonly state: ExtensionState;
  readonly configuration: () => RuntimeConfiguration;
  /** The workspace-instructions summary for this run; empty when off or absent. */
  readonly knowledge?: () => string;
  readonly targetRouter: (manifest: CapabilityManifest) => RuntimeToolExecutorPort;
  readonly fingerprint: (signal: AbortSignal) => Promise<RuntimeFingerprint>;
  readonly hash: (value: unknown) => string;
  readonly setActive: (runtime: RuntimeRunService | undefined, runId?: string) => void;
  /** Writes what a resume knows onto the request the window registers, and onto this run's copy. */
  readonly restore: (restored: RestoredRequest) => void;
  /** Holds this run to Plan until it ends, whatever the window's agent mode becomes. */
  readonly pinPlan?: () => void;
  /** Withdraw the run's approval prompts once it can no longer answer them. */
  readonly releaseApprovals: () => void;
  /** Whether the conversation's answers were built from outside text. */
  readonly earlierOutsideText?: ReadOutsideHistory;
  /** Writes the user's approval answers into this run's journal. Returns the stop. */
  readonly recordApprovals?: (journal: ApprovalReceiptSink) => () => void;
}

interface RuntimeFingerprint {
  readonly account: string;
  readonly workspace: string;
  readonly target: string;
  readonly policy: string;
  readonly files: string;
  readonly gitHead: string;
}

/**
 * Carries endings this side decided on to the panel, and nowhere else.
 *
 * The backend streams the whole step trail already, so forwarding everything
 * would show each tool twice. What it cannot stream is an ending decided here —
 * a denied tool, a cancel — because it does not know about it yet. Those went
 * into a sink that discarded them, so the panel was never told the run had
 * ended and reported "The ClawAI run ended without reporting a result" for what
 * was really a tool the user had refused.
 *
 * The panel is the only destination on purpose. The reducer's ledger belongs to
 * the backend and admits events strictly in sequence — `lastSequence + 1` —
 * while these carry the run service's own counter, an unrelated series. The
 * first version of this fix passed both to the same place and every run died
 * with "Runtime event sequence must advance from 40 to 41". Taking only a panel
 * callback here is what makes that mistake impossible to repeat.
 */
export function forwardLocalTerminals(
  toPanel: (event: RuntimeEvent) => void,
  onEnded: () => void,
): { publishBatch: (events: readonly RuntimeEvent[]) => void } {
  return {
    publishBatch: (events) => {
      for (const event of events) {
        if (!isRuntimeRunEnded(event.type)) continue;
        onEnded();
        localRunEndings.publish({ kind: 'event', event });
        toPanel(event);
      }
    },
  };
}

function pinned(
  dependencies: Pick<RuntimeStudioExecutionDependencies, 'pinPlan'>,
  agentMode: AgentMode,
): AgentMode {
  if (agentMode === 'PLAN') dependencies.pinPlan?.();
  return agentMode;
}

export async function executeRuntimeStudio(
  dependencies: RuntimeStudioExecutionDependencies,
): Promise<void> {
  await continueOnBudget(dependencies, (current) =>
    executeWithModelFallback(current, executeRuntimeStudioOnModel),
  );
}

function detailPort({ onToolDetail }: RuntimeStudioInput) {
  return onToolDetail === undefined ? {} : { onToolDetail };
}

/** A fallback model is a chosen model, and a chosen model cannot also name a router mode. */
function startCarriers(input: RuntimeStudioInput): { carriers?: RuntimeStartCarriers } {
  if (input.carriers === undefined) return {};
  const { routingMode, ...rest } = input.carriers;
  return input.provider === undefined && routingMode !== undefined
    ? { carriers: { ...rest, routingMode } }
    : { carriers: rest };
}

/**
 * A chat answer on this engine can use a connected app or the web on the server
 * without any event here, so a run that may write reads that from the history.
 */
function noteEarlierAnswers(
  dependencies: RuntimeStudioExecutionDependencies,
  threadId: string,
  signal: AbortSignal,
  readOnly?: boolean,
): Promise<() => void> {
  const read = readOnly === true ? undefined : dependencies.earlierOutsideText;
  return noteEarlierOutsideText(read, threadId, signal);
}

/**
 * The server researches, or reads a link or a large attachment, before the first
 * turn, and that text stays in the conversation.
 */
function noteServerResearch(input: RuntimeStudioInput): void {
  const { researchMode, outsideReading } = input.carriers ?? {};
  const reads = researchMode !== undefined || outsideReading === true;
  webText.mark(reads ? input.threadId : undefined);
  webText.receive(input.threadId, input.prompt);
}

async function executeRuntimeStudioOnModel(
  dependencies: RuntimeStudioExecutionDependencies,
): Promise<void> {
  const { input, manifest, epochs, router } = dependencies;
  // The caller supplies the catalog so it can describe roots that only exist
  // for this run, such as an approved external output folder.
  const baseDefinitions = dependencies.definitions ?? router.definitions();
  // The host decides whether a brief warrants the flagship pipeline, rather
  // than leaving it to the model to opt in. The decision is applied before the
  // catalog hash below, so the description the model reads is the one this run
  // committed to.
  const admission = flagshipAdmission(input.prompt);
  noteServerResearch(input);
  const definitions = withFlagshipRequirement(baseDefinitions, admission);
  // Read once and reuse: the run and the journal entry that describes it must
  // agree on what this run was allowed to spend, and the setting can change
  // under a long run.
  const effortMode = dependencies.configuration().effortMode;
  const agentMode = pinned(dependencies, dependencies.configuration().agentMode);
  const stylePreamble = outputStylePreamble(dependencies.configuration().outputStyle);
  const runtimeBudget = effortBudget(effortMode);
  const traceId = input.requestId;
  const spanId = `span:${randomUUID()}`;
  const startedAt = new Date().toISOString();
  dependencies.observability.emit({
    name: 'runtime.v2.run',
    traceId,
    spanId,
    startedAt,
    status: 'unset',
    // effortMode rides along so a run's cost can be attributed to the setting
    // that chose it. Comparing modes is impossible if the trace does not say
    // which one was in force.
    attributes: { threadId: input.threadId, toolCount: definitions.length, effortMode },
  });
  // Tool spans and the run's usage counts, for an exporting sink. Names and
  // numbers only: arguments and results never enter a span.
  const telemetry = new RunTelemetryRecorder(traceId, spanId);
  // Whether the run reached an end state of its own, as opposed to the stream
  // being torn down under it by an error, a cancel, or a dropped connection.
  const outcome: RuntimeStudioOutcome = { ended: false, idleFailed: false };
  let followedRunId: string | undefined;
  let recordJournal: ((event: RuntimeEvent) => Promise<void>) | undefined;
  let stopRecordingApprovals: () => void = () => undefined;
  const deliver = (event: RuntimeEvent): void => {
    if (isRuntimeRunEnded(event.type)) outcome.ended = true;
    dependencies.state.applyRuntimeEvent(event);
    input.onEvent(event);
  };
  const failOnIdle = (error: unknown): Promise<Error | undefined> =>
    endIdleRun(
      error,
      followedRunId === undefined
        ? undefined
        : {
            runId: followedRunId,
            epochs,
            state: dependencies.state,
            toPanel: input.onEvent,
            ...(recordJournal === undefined ? {} : { record: recordJournal }),
          },
      outcome,
    );
  const runtime = new RuntimeRunService({
    clock: { now: Date.now },
    currentEpochs: () => epochs,
    eventSink: forwardLocalTerminals(
      (event) => {
        if (!outcome.idleFailed) input.onEvent(event);
      },
      () => {
        outcome.ended = true;
      },
    ),
    executor: dependencies.targetRouter(manifest),
    policy: dependencies.policy,
    ...(dependencies.hooks === undefined ? {} : { hooks: dependencies.hooks }),
    soleRootKey: dependencies.soleRootKey,
    receiptId: () => `receipt:${randomUUID()}`,
    transport: dependencies.transport,
    ...detailPort(dependencies.input),
  });
  let releaseHistory = (): void => undefined;
  dependencies.setActive(runtime);
  const detachStop = cancelOnAbort(input.signal, runtime);
  try {
    releaseHistory = await noteEarlierAnswers(
      dependencies,
      input.threadId,
      input.signal,
      input.readOnly,
    );
    const runStart = {
      runId: `runtime:${randomUUID()}`,
      turnId: `turn:${randomUUID()}`,
      threadId: input.threadId,
      clientRequestId: input.requestId,
      idempotencyKey: `request:${input.requestId}`,
      // The mode rides on the prompt here and not at the caller, so the
      // journal's goal stays the raw request. Resuming re-applies the mode it
      // restores; a goal that already carried the instruction would collect a
      // second copy of it on every resume.
      prompt: composePrompt({
        agentMode,
        stylePreamble,
        content: withKnowledge(dependencies.knowledge, input.prompt),
      }),
      // Omitted entirely when there are none: the field is optional on the
      // wire, and sending an empty array would make every run look like one
      // that had attachments and lost them.
      ...(input.fileIds === undefined || input.fileIds.length === 0
        ? {}
        : { fileIds: [...input.fileIds] }),
      ...startCarriers(input),
      manifestHash: dependencies.hash(manifest),
      toolCatalogHash: dependencies.hash(definitions),
      provider: input.provider ?? 'AUTO',
      model: input.model ?? 'AUTO',
      epochs,
      definitions,
      budget: runtimeBudget,
    };
    const receipt = await startUnlessStopped(
      () => runtime.start(runStart),
      () => runtime.cancel(),
      input.signal,
    );
    dependencies.setActive(runtime, receipt.runId);
    followedRunId = receipt.runId;
    const journal = new RuntimeJournalTracker(dependencies.journals);
    recordJournal = (event) => journal.record(event);
    const journalStart = journal.start({
      runId: receipt.runId,
      threadId: input.threadId,
      goal: input.prompt,
      policySnapshotHash: dependencies.hash({
        epochs,
        mode: dependencies.configuration().permissionMode,
        effortMode,
      }),
      capabilitySnapshotHash: dependencies.hash(manifest),
      fingerprints: await dependencies.fingerprint(input.signal),
      budget: runtimeBudget,
      createdAt: startedAt,
      agentMode,
      recovery: {
        version: 1,
        start: {
          turnId: runStart.turnId,
          clientRequestId: runStart.clientRequestId,
          idempotencyKey: runStart.idempotencyKey,
          manifestHash: runStart.manifestHash,
          toolCatalogHash: runStart.toolCatalogHash,
          provider: runStart.provider,
          model: runStart.model,
          routingMode: startedRoutingMode(runStart),
          epochs: runStart.epochs,
          definitions: [...runStart.definitions],
        },
        budgetState: {
          budget: runtimeBudget,
          startedAtMs: Date.parse(startedAt),
          usage: {
            modelTurns: 0,
            toolCalls: 0,
            toolRounds: 0,
            repairAttempts: 0,
            outputBytes: 0,
            toolResultBytes: 0,
          },
        },
      },
    });
    await raceAbort(journalStart, input.signal);
    stopRecordingApprovals = recordApprovalsInto(dependencies, journal);
    await dependencies.stream.follow(
      receipt.runId,
      runtime,
      {
        onEvent: async (event) => {
          await journal.record(event);
          observeTelemetry(dependencies, telemetry, event);
          if (event.type === 'steering.received' && typeof event.payload.message === 'string') {
            dependencies.flagship.steerIfActive(event.payload.message);
          }
          deliver(event);
        },
      },
      input.signal,
    );
    emitCompletion(
      dependencies,
      telemetry,
      { traceId, spanId, startedAt },
      definitions.length,
      'ok',
    );
  } catch (error) {
    emitCompletion(
      dependencies,
      telemetry,
      { traceId, spanId, startedAt },
      definitions.length,
      'error',
    );
    if (!input.signal.aborted) {
      localRunEndings.publish({ kind: 'thrown', runId: followedRunId, error });
    }
    // The idle watchdog's reason is shown in the user's language, and ends the
    // run as a failure before the cleanup cancel below can look like a user stop.
    throw (await failOnIdle(error)) ?? error;
  } finally {
    // First, before anything withdraws a card: a withdrawn card is not the user's answer.
    stopRecordingApprovals();
    detachStop();
    // A run nobody is following any more has to be told to stop. Leaving it
    // meant the backend went on executing a run whose answer could no longer
    // reach anyone, and kept holding the one runtime slot — so the user's next
    // prompt queued behind a run that had already failed in front of them.
    // `cancel` is idempotent, so a run that ended on its own is left alone.
    if (!outcome.ended || outcome.idleFailed) await runtime.cancel().catch(() => undefined);
    // Whatever this run was still asking the user, it can no longer hear the
    // answer. An abandoned prompt is modal: it swallows every click aimed at
    // the composer, so the next message cannot be typed at all.
    dependencies.releaseApprovals();
    releaseHistory();
    dependencies.setActive(undefined);
  }
}

export async function recoverRuntimeStudio(
  dependencies: RuntimeStudioExecutionDependencies,
  journal: DurableRunJournal,
  binding: RuntimeCommandBinding,
): Promise<void> {
  const capsule = journal.recovery;
  if (capsule === undefined) throw new Error('Runtime recovery capsule is unavailable');
  const outcome: RuntimeStudioOutcome = { ended: false, idleFailed: false };
  const deliver = (event: RuntimeEvent): void => {
    if (isRuntimeRunEnded(event.type)) outcome.ended = true;
    dependencies.state.applyRuntimeEvent(event);
    dependencies.input.onEvent(event);
  };
  const runtime = new RuntimeRunService({
    clock: { now: Date.now },
    currentEpochs: () => binding.epochs,
    eventSink: forwardLocalTerminals(
      (event) => {
        if (!outcome.idleFailed) dependencies.input.onEvent(event);
      },
      () => {
        outcome.ended = true;
      },
    ),
    executor: dependencies.targetRouter(dependencies.manifest),
    policy: dependencies.policy,
    ...(dependencies.hooks === undefined ? {} : { hooks: dependencies.hooks }),
    soleRootKey: dependencies.soleRootKey,
    receiptId: () => `receipt:${randomUUID()}`,
    transport: dependencies.transport,
    ...detailPort(dependencies.input),
  });
  const releaseHistory = await noteEarlierAnswers(
    dependencies,
    journal.threadId,
    dependencies.input.signal,
  );
  // A resumed run is in no conversation the policy can look up, so it carries the mark itself.
  if (webText.holds(journal.threadId)) webText.mark(journal.runId);
  releaseHistory();
  dependencies.input.onResumedThread?.(journal.threadId);
  const agentMode = pinned(
    dependencies,
    resumeAgentMode(journal.agentMode, dependencies.configuration().agentMode),
  );
  // Before the run is registered below: its helpers read its route and conversation from here.
  dependencies.restore({ ...resumedRoute(capsule.start), threadId: journal.threadId });
  const tracker = new RuntimeJournalTracker(dependencies.journals);
  tracker.resume(journal);
  runtime.recover(
    {
      runId: journal.runId,
      threadId: journal.threadId,
      budget: capsule.budgetState.budget,
      definitions: capsule.start.definitions,
      epochs: capsule.start.epochs,
      turnId: capsule.start.turnId,
      clientRequestId: capsule.start.clientRequestId,
      idempotencyKey: capsule.start.idempotencyKey,
      prompt: composePrompt({
        agentMode,
        stylePreamble: outputStylePreamble(dependencies.configuration().outputStyle),
        content: withKnowledge(dependencies.knowledge, journal.goal),
      }),
      manifestHash: capsule.start.manifestHash,
      toolCatalogHash: capsule.start.toolCatalogHash,
      provider: capsule.start.provider,
      model: capsule.start.model,
    },
    {
      budget: capsule.budgetState,
      lastEventSequence: journal.lastEventSequence,
      invocations: journal.invocations,
    },
  );
  dependencies.setActive(runtime, journal.runId);
  const stopRecordingApprovals = recordApprovalsInto(dependencies, tracker);
  const detachStop = cancelOnAbort(dependencies.input.signal, runtime);
  try {
    // A new window has never seen the run and would refuse every event after the cursor.
    dependencies.state.resumeRuntimeRun({
      runId: journal.runId,
      epochs: capsule.start.epochs,
      lastSequence: journal.lastEventSequence,
      invocations: journal.invocations,
    });
    await dependencies.stream.follow(
      journal.runId,
      runtime,
      {
        onEvent: async (event) => {
          await tracker.record(event);
          deliver(event);
        },
      },
      dependencies.input.signal,
      journal.lastEventSequence,
    );
  } catch (error) {
    throw (
      (await endIdleRun(
        error,
        {
          runId: journal.runId,
          epochs: binding.epochs,
          state: dependencies.state,
          toPanel: dependencies.input.onEvent,
          record: (event) => tracker.record(event),
        },
        outcome,
      )) ?? error
    );
  } finally {
    stopRecordingApprovals();
    detachStop();
    if (!outcome.ended || outcome.idleFailed) await runtime.cancel().catch(() => undefined);
    dependencies.releaseApprovals();
    dependencies.setActive(undefined);
  }
}

/** Attaches this run's journal to the user's approval answers. The result detaches it. */
function recordApprovalsInto(
  dependencies: RuntimeStudioExecutionDependencies,
  journal: ApprovalReceiptSink,
): () => void {
  return dependencies.recordApprovals?.(journal) ?? (() => undefined);
}

function observeTelemetry(
  dependencies: RuntimeStudioExecutionDependencies,
  telemetry: RunTelemetryRecorder,
  event: RuntimeEvent,
): void {
  const toolSpan = telemetry.observe(event);
  if (toolSpan !== undefined) dependencies.observability.emit(toolSpan);
}

function emitCompletion(
  dependencies: RuntimeStudioExecutionDependencies,
  telemetry: RunTelemetryRecorder,
  run: { readonly traceId: string; readonly spanId: string; readonly startedAt: string },
  toolCount: number,
  status: 'ok' | 'error',
): void {
  const { traceId, spanId, startedAt } = run;
  const completedAt = new Date().toISOString();
  dependencies.observability.emitUsage(telemetry.usage(traceId, status, startedAt, completedAt));
  dependencies.observability.emit({
    name: 'runtime.v2.run',
    traceId,
    spanId,
    startedAt,
    completedAt,
    status,
    attributes: { threadId: dependencies.input.threadId, toolCount },
  });
}
