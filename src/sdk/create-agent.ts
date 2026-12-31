import path from 'node:path';
import { env } from 'node:process';

import { effortBudget } from '../core/effort-mode';
import { EMPTY_ANSWER_MESSAGE } from '../core/empty-answer.constants';
import { headlessExitCode } from '../core/headless-outcome';
import { headlessStateDirectory } from '../headless/headless-session-store';
import { HeadlessTransport } from '../headless/headless-transport';

import { contextProblem } from './agent-context';
import { agentEventFrom } from './agent-events';
import { assertAgentInputs, promptWithInstructions } from './agent-inputs';
import { runAgent } from './agent-sdk';
import { AGENT_SDK_DEFAULTS } from './agent-sdk.constants';
import { withSpendLimit } from './agent-spend-limit';
import { createTeam } from './agent-team';
import { maxAgentsProblem } from './agent-team-args';
import { teamBinding } from './agent-team-binding';
import { agentToolkit } from './agent-toolkit';
import { runWithContinuations } from './auto-continue';
import { resolveRunBudget, resultByteLimit } from './budget-profiles';
import { sandboxedCommandRuntime } from './command-tool';
import { contextualized } from './create-agent-context';
import { failedResult, redactedFailure, withDenials } from './create-agent-failure';
import { doneCheckRunner, doneChecksProblem } from './done-checks';
import { knowledgePrivacyOf, promptWithKnowledge } from './knowledge-preamble';
import { limitFailureOfEvent } from './limit-failure';
import { createNotesStore } from './notes-store';
import { promptWithNotes } from './notes-tool';
import { observedToolkit } from './observed-toolkit';
import { outsideReadingOptions } from './outside-reading-start';
import { markContinuedThread, outsideTextConversation } from './outside-text-session';
import { loadPromptImages } from './prompt-images';
import { createRepetitionGuard } from './repetition-guard';
import { guardedOutcome, stuckEvent, stuckFields } from './repetition-guard-result';
import { assertRunLimits, createRunGuard, describeBudgetTrip } from './run-budget';
import { runPresenceFor } from './run-presence';
import { failureFields, isFailureEnding, runtimeFailureReason } from './runtime-failure';
import { ScopedRulesRun, promptWithScopedRules, withScopedRules } from './scoped-rules-run';
import { isServerBudgetEvent, withResultBudgetNotes } from './server-budget';
import { adoptRefreshableSession, liveTokenOf } from './session-credentials';
import { openPlan } from './task-plan-agent';
import { planGateReport, promptWithPlan } from './task-plan-prompt';
import { summarize } from './task-plan-steps';
import { describeTools } from './tool-alias';
import { spentToolAllowance } from './tool-allowance';
import { toolsProfileProblem } from './tools-profile';

import type { StuckInfo } from '../core/repetition-guard.types';
import type { HeadlessStreamEvent } from '../headless/headless-session.types';
import type { AgentBudgetField, AgentRunResult, RuntimeTransportPort } from './agent-sdk.types';
import type { AgentTeam } from './agent-team-tool.types';
import type { RunTally } from './create-agent-failure.types';
import type {
  Agent,
  AgentConfig,
  AgentEvent,
  AgentResult,
  AgentRunCallOptions,
} from './create-agent.types';
import type { NotesStore } from './notes-tool.types';
import type { RunBudgetTrip } from './run-budget.types';
import type { RunPresence } from './run-presence.types';
import type { PlanStore } from './task-plan-tool.types';
import type { VisionImage } from './vision-tool.types';

/** What one agent remembers between runs: its thread, its tool list, and images not yet sent. */
interface AgentSession {
  threadId: string | undefined;
  tools: string;
  images: readonly VisionImage[];
}

/**
 * A host-free agent bound to one workspace and one identity.
 *
 * `run` never throws for a run that went wrong: it resolves with an outcome and
 * the exit code the headless contract promises for it, so a caller can branch
 * on a value instead of guessing what an exception meant. Local tools — files,
 * a bounded command, read-only git, and MCP servers when configured — execute
 * on this machine, and only within `permissions`.
 *
 * The agent is one conversation: the first run's thread (or the `threadId`
 * given) is reused by every later run, and is readable as `agent.threadId`.
 */
export function createAgent(given: AgentConfig): Agent {
  const conversation = outsideTextConversation(given, () => session.threadId);
  const { config } = conversation;
  assertAgentInputs(config);
  const profileIssue =
    config.toolsProfile === undefined ? undefined : toolsProfileProblem(config.toolsProfile);
  if (profileIssue !== undefined) throw new RangeError(profileIssue);
  assertSomeToolRemains(config);
  const checkProblem = doneChecksProblem(config.doneChecks ?? []);
  if (checkProblem !== undefined) throw new RangeError(checkProblem);
  const contextIssue = config.context === undefined ? undefined : contextProblem(config.context);
  if (contextIssue !== undefined) throw new RangeError(contextIssue);
  const teamIssue = maxAgentsProblem(config.maxAgents);
  if (teamIssue !== undefined) throw new RangeError(teamIssue);
  const root = path.resolve(config.workspaceRoot);
  const sandboxed = sandboxedCommandRuntime(config.permissions?.sandbox, root);
  const checkDone = doneCheckRunner(config.doneChecks, root, sandboxed);
  const session: AgentSession = {
    threadId: config.threadId,
    tools: '',
    images:
      config.images === undefined ? [] : loadPromptImages(config.images, config.workspaceRoot),
  };
  const notes = createNotesStore({
    workspace: path.resolve(config.workspaceRoot),
    threadId: () => session.threadId,
    stateDirectory: headlessStateDirectory(env),
  });
  // A new conversation starts with a blank notebook: notes kept from an earlier
  // task in this workspace once steered a fresh run into the wrong feature.
  if (config.threadId === undefined) notes.clear();
  const opened = openPlan(config, () => session.threadId);
  const rules = config.loadKnowledge === true ? new ScopedRulesRun(root) : undefined;
  const { plan } = opened;
  let preloaded = opened.preloaded;
  // A resumed conversation starts with what its last run wrote down.
  let resumed = config.threadId !== undefined;
  const runLimited = async (prompt: string, options: AgentRunCallOptions): Promise<AgentResult> => {
    const built = await contextualized(config, prompt, options);
    if (typeof built !== 'string') return built;
    const ruled = promptWithScopedRules(rules, prompt, built);
    const known =
      config.loadKnowledge === true && session.threadId === undefined
        ? promptWithKnowledge(config.workspaceRoot, ruled, knowledgePrivacyOf(config))
        : ruled;
    const noted = resumed ? promptWithNotes(known, notes) : known;
    const first = resumed || preloaded ? promptWithPlan(noted, plan) : noted;
    if (preloaded) options.onEvent?.({ type: 'run.plan', ...summarize(plan.list()) });
    resumed = false;
    preloaded = false;
    // The team lives for this run: its children are cancelled when the run is over.
    const team = createTeam(config, createAgent);
    const presence = runPresenceFor(config);
    try {
      return await runWithContinuations({
        prompt: first,
        options,
        hasThread: () => session.threadId !== undefined,
        withNotes: (text) => promptWithPlan(promptWithNotes(text, notes), plan),
        planGate: () => planGateReport(plan, config.requirePlan === true),
        toolList: () => session.tools,
        checkDone,
        runOne: (text, callOptions) =>
          runOnce({ config, session, notes, plan, rules, team, presence }, text, callOptions),
      });
    } finally {
      presence?.close();
      await team?.close();
    }
  };
  return {
    get threadId() {
      return session.threadId;
    },
    run: (prompt, options = {}) =>
      conversation.judged(() =>
        withSpendLimit(config, options, (limited) => runLimited(prompt, limited)),
      ),
  };
}

/**
 * A tool filter that removes everything is a usage mistake. Left alone the run
 * would send an empty tool list and die on the server's own validation, so it
 * is refused here, before anything is sent.
 */
function assertSomeToolRemains(config: AgentConfig): void {
  const filtered =
    (config.allowedTools ?? []).length +
    (config.disallowedTools ?? []).length +
    (config.toolsProfile === undefined ? 0 : 1);
  if (filtered === 0) return;
  const probe = agentToolkit(config);
  const none = probe.definitions.length === 0;
  probe.dispose?.();
  if (none) {
    throw new RangeError(
      'No tool is left for the agent: --allowed-tools, --disallowed-tools and --tools-profile together remove every tool. Allow at least one tool.',
    );
  }
}

/** The most bytes one tool result may carry back to the model. */
function toolResultLimit(config: AgentConfig, options: AgentRunCallOptions): number {
  return config.effort === undefined
    ? resultByteLimit(options.budgetProfile)
    : effortBudget(config.effort).maxToolResultBytes;
}

/** Counts what one stream event says toward the result, and passes it on. */
function recordEvent(
  raw: HeadlessStreamEvent,
  run: { config: AgentConfig; tally: RunTally; emit: (event: AgentEvent) => void },
): void {
  const { config, tally, emit } = run;
  if (isServerBudgetEvent(raw)) tally.serverBudget = true;
  if (isFailureEnding(raw.type)) {
    const limit = limitFailureOfEvent(raw, config.backendUrl);
    tally.failure = redactedFailure(limit?.error ?? runtimeFailureReason(raw), config);
    tally.limitCode = limit?.limitCode;
  }
  const event = agentEventFrom(raw);
  if (event?.type === 'text') tally.text += event.text;
  if (event !== undefined) emit(event);
}

async function runOnce(
  agent: {
    config: AgentConfig;
    session: AgentSession;
    notes: NotesStore;
    plan: PlanStore;
    rules: ScopedRulesRun | undefined;
    team: AgentTeam | undefined;
    presence: RunPresence | undefined;
  },
  prompt: string,
  options: AgentRunCallOptions,
): Promise<AgentResult> {
  const { config, session, notes, plan, rules, team, presence } = agent;
  assertRunLimits(options);
  const emit = (event: AgentEvent): void => options.onEvent?.(event);
  const guard = createRunGuard(options, options.signal, () => team?.callsHeld() ?? 0);
  const tally = {
    denied: 0,
    calls: 0,
    text: '',
    signingIn: true,
    runId: '',
    serverBudget: false,
    failure: '',
    limitCode: undefined as string | undefined,
  };
  // Calls wait out a runtime that is briefly away, and stop when the guard's
  // signal does, so a cancel or --max-duration ends a wait as well as a run.
  const transport =
    config.transport ??
    new HeadlessTransport(
      config.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl,
      {
        ...config.retry,
        signal: guard.signal,
        onRetry: (notice) => {
          emit({ type: 'run.retrying', ...notice });
        },
      },
      config.modelEffort,
    );
  const credential = { token: 'token' in config.auth ? config.auth.token : undefined };
  adoptRefreshableSession(transport, config.auth);
  const liveToken = liveTokenOf(transport, credential);
  const inner = agentToolkit(
    config,
    {
      store: notes,
      plan,
      onPlanChanged: (summary) => {
        emit({ type: 'run.plan', ...summary });
      },
      onNoteAdded: (info) => {
        emit({ type: 'note.added', ...info });
      },
      onWriteScopeViolation: (violation) => {
        emit({ type: 'write-scope.violation', ...violation });
      },
    },
    liveToken,
    team,
  );
  team?.attach(
    teamBinding({
      signal: guard.signal,
      emit,
      callsSoFar: () => tally.calls,
      guardCalls: options.maxToolCalls,
      serverCalls: toolCallLimit(config, options),
      maxDurationMs: options.maxDurationMs,
      token: liveToken,
    }),
  );
  session.tools = describeTools(inner.definitions);
  const noted = withResultBudgetNotes(
    withScopedRules(inner, rules),
    toolResultLimit(config, options),
  );
  // A run that loops on one call is ended here: `stop` aborts the stream, and the
  // guard's own signal (when a limit is set) still ends it as `exhausted`.
  const stop = new AbortController();
  const repetition = createRepetitionGuard({
    onStuck: (info) => {
      emit(stuckEvent(info));
      stop.abort();
    },
  });
  const runSignal =
    guard.signal === undefined ? stop.signal : AbortSignal.any([guard.signal, stop.signal]);
  const toolkit = guard.guard(observedToolkit(repetition.guard(noted), emit, tally));
  let releaseHistory = (): void => undefined;
  try {
    // Signed in here rather than inside runAgent, so a refusal can be told
    // apart from a later one: during sign-in any client error is the credential.
    const token = 'token' in config.auth ? config.auth.token : await transport.signIn(config.auth);
    tally.signingIn = false;
    credential.token = token;
    reportSignedIn(presence, transport, liveToken);
    const thread = { current: session.threadId, given: config.threadId };
    releaseHistory = await markContinuedThread(
      transport,
      token,
      thread,
      config.outsideText,
      runSignal,
    );
    const report = await runAgent({
      prompt: promptWithInstructions(prompt, config.systemPrompt),
      toolkit,
      token,
      provider: config.provider,
      model: config.model,
      fallbackModels: config.fallbackModels,
      onModelFallback: (info) => {
        emit({ type: 'model.fallback', ...info });
      },
      onProviderRetry: (notice) => {
        emit({ type: 'run.retrying', ...notice });
      },
      onProviderPaused: (info) => {
        emit({ type: 'provider.paused', ...info });
      },
      sleep: config.retry?.sleep,
      title: options.title,
      ...outsideReadingOptions(config, options.typedWords),
      budgetProfile: options.budgetProfile,
      threadId: session.threadId,
      images: session.images,
      useMemory: config.useMemory,
      onImagesNotDelivered: (info) => {
        emit({ type: 'images.not-delivered', ...info });
      },
      onMemoryUnchanged: (info) => {
        emit({ type: 'thread.memory-unchanged', ...info });
      },
      deadlineMs: config.deadlineMs ?? effortDeadlineMs(config),
      deferTools: config.deferTools,
      transport,
      signal: runSignal,
      ...budgetFor(config, options),
      onStarted: (run) => {
        tally.runId = run.runId;
        session.threadId = run.threadId;
        // The images belong to the first prompt only; later runs on the thread carry them in context.
        session.images = [];
        emit({ type: 'run.started', ...run });
      },
      onEvent: (raw) => {
        recordEvent(raw, { config, tally, emit });
      },
    });
    return finishReport(emit, report, tally, {
      trip: guard.tripped(),
      stuck: repetition.stuck(),
      limit: toolCallLimit(config, options),
    });
  } catch (error) {
    const trip = guard.tripped();
    const aborted = options.signal?.aborted === true;
    return finish(
      emit,
      failedResult(error, { trip, aborted, tally, session, config, stuck: repetition.stuck() }),
      trip,
    );
  } finally {
    releaseHistory();
    guard.dispose();
    inner.dispose?.();
  }
}

/** Presence starts at the first sign-in, with the token as it is at each beat. */
function reportSignedIn(
  presence: RunPresence | undefined,
  transport: RuntimeTransportPort,
  liveToken: () => string | undefined,
): void {
  const heartbeat = transport.heartbeat?.bind(transport);
  if (presence === undefined || heartbeat === undefined) return;
  presence.signedIn((signal) => heartbeat(liveToken() ?? '', signal));
}

/** Ends a run the loop reported: a guard trip wins, then a stuck loop, then a spent tool allowance. */
function finishReport(
  emit: (event: AgentEvent) => void,
  report: AgentRunResult,
  tally: RunTally,
  seen: {
    trip: RunBudgetTrip | undefined;
    stuck: StuckInfo | undefined;
    limit: number | undefined;
  },
): AgentResult {
  const { trip } = seen;
  const stuck = trip === undefined ? seen.stuck : undefined;
  const spent = spentAllowance(report, { trip, stuck }, seen.limit);
  return finish(emit, reportedResult(report, tally, { trip, stuck, spent }), trip ?? spent);
}

/** The tool allowance a run spent in full, unless a guard or the repetition check already ended it. */
function spentAllowance(
  report: AgentRunResult,
  ended: { trip: RunBudgetTrip | undefined; stuck: StuckInfo | undefined },
  limit: number | undefined,
): RunBudgetTrip | undefined {
  return ended.trip === undefined && ended.stuck === undefined
    ? spentToolAllowance(report, limit)
    : undefined;
}

/** No words and no work is not a success, whatever the runtime called it. */
function answered(
  outcome: AgentResult['outcome'],
  toolCalls: number,
  text: string,
): { outcome: AgentResult['outcome']; error?: string } {
  return outcome === 'completed' && toolCalls === 0 && text.trim() === ''
    ? { outcome: 'failed', error: EMPTY_ANSWER_MESSAGE }
    : { outcome };
}

/** The result of a run that ended on its own or on a guard, from the loop's report. */
function reportedResult(
  report: AgentRunResult,
  tally: RunTally,
  guards: {
    trip: RunBudgetTrip | undefined;
    stuck: StuckInfo | undefined;
    spent: RunBudgetTrip | undefined;
  },
): AgentResult {
  const { trip, stuck, spent } = guards;
  const guarded =
    spent === undefined
      ? guardedOutcome(withDenials(report.outcome, tally.denied), guards)
      : 'exhausted';
  const { outcome, ...emptyError } = answered(guarded, report.toolCalls, tally.text);
  return {
    ...report,
    outcome,
    exitCode: headlessExitCode(outcome),
    deniedCalls: tally.denied,
    text: tally.text,
    ...failureFields(report, tally.failure),
    ...emptyError,
    ...(tally.limitCode !== undefined && isFailureEnding(report.terminalEvent)
      ? { limitCode: tally.limitCode }
      : {}),
    ...tripFields(trip, report.toolCalls),
    ...(spent === undefined ? {} : { error: describeBudgetTrip(spent) }),
    ...stuckFields(stuck),
    ...((tally.serverBudget || spent !== undefined) && trip === undefined && stuck === undefined
      ? { budgetExhausted: true as const }
      : {}),
  };
}

/**
 * A guard that stopped the run says so in `error`, and its tool count never
 * exceeds the limit: the refused call past it was not run.
 */
function tripFields(
  trip: RunBudgetTrip | undefined,
  toolCalls: number,
): { error?: string; toolCalls?: number } {
  if (trip === undefined) return {};
  const capped = trip.budget === 'tool-calls' ? Math.min(toolCalls, trip.limit) : toolCalls;
  return { error: describeBudgetTrip(trip), toolCalls: capped };
}

function finish(
  emit: (event: AgentEvent) => void,
  result: AgentResult,
  trip?: RunBudgetTrip,
): AgentResult {
  if (trip !== undefined) emit({ type: 'budget.exhausted', ...trip });
  emit({ type: 'run.finished', result });
  return result;
}

/** The wall clock the effort table gives, when an effort was named and no deadline was. */
function effortDeadlineMs(config: AgentConfig): number | undefined {
  return config.effort === undefined ? undefined : effortBudget(config.effort).maxRuntimeMs;
}

/** The tool calls the run is allowed: the effort table, else the profile's own limit. */
function toolCallLimit(config: AgentConfig, options: AgentRunCallOptions): number | undefined {
  return resolveRunBudget(options.budgetProfile, 0, budgetFor(config, options).budget).maxToolCalls;
}

/** The run budget fields this configuration sets: the effort's table, narrowed by `maxTurns`. */
function budgetFor(
  config: AgentConfig,
  options: AgentRunCallOptions,
): { budget?: Partial<Record<AgentBudgetField, number>> } {
  const base = config.effort === undefined ? {} : effortBudget(config.effort);
  const turns =
    options.maxTurns === undefined
      ? {}
      : { maxModelTurns: options.maxTurns, maxToolRounds: options.maxTurns };
  const budget = { ...base, ...turns };
  return Object.keys(budget).length === 0 ? {} : { budget };
}
