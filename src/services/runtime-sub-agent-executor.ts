import { createHash, randomUUID } from 'node:crypto';

import { acknowledge, inboxFor, registerAddress, retireAddress } from '../core/agent-mailbox';
import { fileTransactionSchema } from '../core/file-transaction';
import { findingsSchema, type Finding } from '../core/findings';
import { describeLimitRefusal, refusalCodeOf } from '../core/limit-refusal';
import { subAgentGraphSchema } from '../core/multi-agent-dag';
import { SSH_READ_TOOL_NAME } from '../core/ssh-read.constants';
import { buildInheritedContext } from '../core/sub-agent-inheritance';
import {
  attributionModelLabel,
  sessionUsageAttribution,
  totalOnlyTokens,
} from '../core/usage-attribution';
import {
  AgentBoardToolExecutor,
  agentBoardToolDefinition,
} from '../infrastructure/agent-board-tool-executor';
import {
  AgentMailboxToolExecutor,
  agentMailboxToolDefinition,
} from '../infrastructure/agent-mailbox-tool-executor';
import { isFailureEnding } from '../sdk/runtime-failure';

import { RuntimeRunService } from './runtime-run-service';
import { chooseSubAgent } from './sub-agent-file-choice';
import { subAgentEndStatus } from './sub-agent-limit';

import type { BackendClient } from '../backend/backend-client';
import type { AgentBoard } from '../core/agent-board.types';
import type { AgentMailbox } from '../core/agent-mailbox.types';
import type { FileAgentCatalog } from '../core/file-agent.types';
import type { SubAgentGraph, SubAgentOutcome, SubAgentTask } from '../core/multi-agent-dag';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type { SubAgentDefinition } from '../core/sub-agent-definitions';
import type { ParentRunContext } from '../core/sub-agent-inheritance.types';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type { RuntimeEventStreamService } from './runtime-event-stream-service';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
  RuntimeToolPolicyDecision,
  RuntimeToolPolicyPort,
} from './runtime-tool-dispatcher';
import type { SubAgentExecutionPort } from './sub-agent-coordinator-service';

export interface RuntimeSubAgentDependencies {
  readonly backend: () => BackendClient;
  readonly currentEpochs: () => ToolInvocation['epochs'];
  readonly definitions: () => readonly ToolDefinition[];
  readonly executor: RuntimeToolExecutorPort;
  readonly policy: RuntimeToolPolicyPort;
  readonly stream: RuntimeEventStreamService;
  readonly transport: BackendRuntimeTransport;
  /** Named sub-agent presets a task may reference by `definitionName`. */
  readonly subAgentPresets: () => Promise<readonly SubAgentDefinition[]>;
  /** Project sub-agents from `.clawai/agents/*.md`; they can only narrow a task. */
  readonly fileAgents: () => Promise<FileAgentCatalog>;
  /**
   * What the delegating run knows, for a task that asked to inherit it. Read
   * at launch rather than captured once, so a child started later sees the
   * decisions the parent made in the meantime.
   */
  readonly parentContext: () => ParentRunContext;
  /**
   * Set only for a nested run that asks the server to research the web: the
   * mode, and the conversation whose holds it inherits. Nothing asks today.
   */
  readonly parentResearch?: () =>
    Pick<RuntimeStartCarriers, 'parentThreadId' | 'researchMode'> | undefined;
  /**
   * The note board this graph shares. One store per coordinator run, because
   * two unrelated graphs reading each other's notes makes every note ambiguous
   * about which run it belongs to.
   */
  readonly board: { read: () => AgentBoard; write: (board: AgentBoard) => void };
  /**
   * The mailbox the workspace shares. Unlike the board it outlives one graph, so
   * a message left for the main session survives until it reads it.
   */
  readonly mailbox: { read: () => AgentMailbox; write: (mailbox: AgentMailbox) => void };
}

interface SubAgentTelemetry {
  changedPaths: Set<string>;
  artifacts: Set<string>;
  findings: Finding[];
  tokens: number;
  toolCalls: number;
  modelTurns: number;
  status: SubAgentOutcome['status'];
  blocker?: string;
  graph?: SubAgentGraph;
  /** The nested run ended here because a tool was denied. */
  refused?: boolean;
}

// The nested runtime's own `run.failed` event carries the real reason (code +
// message), but this executor's report to the user only ever showed the
// generic "Nested runtime failed" — every distinct failure looked identical,
// with nothing to act on. This surfaces what the nested runtime actually said.
export function describeSubAgentFailure(payload: Record<string, unknown>): string {
  const reason = payload.reason;
  if (reason === null || typeof reason !== 'object') return 'Nested runtime failed';
  const record = reason as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  if (code.length === 0 && message.length === 0) return 'Nested runtime failed';
  if (message.length === 0) return `Nested runtime failed: ${code}`;
  if (code.length === 0) return `Nested runtime failed: ${message}`;
  return `Nested runtime failed: ${message} (${code})`;
}

/**
 * Builds the prompt handed to a sub-agent's own runtime.
 *
 * A named preset (`resolveSubAgentDefinition`) only ever adds instructions —
 * its `systemPrompt` and `description` — never a runtime parameter. Tools,
 * model, and budget still come from the task alone, so a definition cannot be
 * used to grant a wider scope than the task itself declares.
 */
export function buildSubAgentPrompt(
  task: SubAgentTask,
  steering: readonly string[],
  preset: SubAgentDefinition | undefined,
  parent?: ParentRunContext,
): string {
  // Inherited context comes before the goal on purpose. A model reads the goal
  // as its instruction; anything after it competes with the instruction, and a
  // child told what to do and then told the history tends to answer the
  // history.
  const inherited = parent === undefined ? '' : buildInheritedContext(task.inherit, parent);
  return [
    `Role: ${task.role}`,
    preset === undefined ? '' : `Definition: ${preset.name} — ${preset.description}`,
    preset === undefined ? '' : preset.systemPrompt,
    inherited,
    `Goal: ${task.goal}`,
    `Worktree/root key: ${task.worktreeId}`,
    `Declared write set: ${task.writeSet.join(', ') || '(read-only)'}`,
    `Acceptance checks:\n${task.acceptanceChecks.map((check) => `- ${check}`).join('\n')}`,
    steering.length === 0 ? '' : `Current steering:\n${steering.join('\n')}`,
    'Do not broaden scope, elevate, push, publish, or access another root.',
  ]
    .filter((part) => part.length > 0)
    .join('\n\n');
}

export class RuntimeSubAgentExecutor implements SubAgentExecutionPort {
  constructor(private readonly dependencies: RuntimeSubAgentDependencies) {}

  async execute(
    task: SubAgentTask,
    steering: () => readonly string[],
    signal: AbortSignal,
  ): Promise<SubAgentOutcome> {
    const { mailbox } = this.dependencies;
    // Addressable only while running, so nothing is accepted for an agent that
    // has already finished and will never read it.
    mailbox.write(registerAddress(mailbox.read(), task.taskId));
    try {
      return await this.executeTask(task, steering, signal);
    } catch (error: unknown) {
      // A refused start (quota, plan or credit) cannot succeed on a retry.
      const code = refusalCodeOf(error);
      if (code === undefined) throw error;
      return this.blocked(task, describeLimitRefusal(code));
    } finally {
      mailbox.write(retireAddress(mailbox.read(), task.taskId));
    }
  }

  private async executeTask(
    requested: SubAgentTask,
    steering: () => readonly string[],
    signal: AbortSignal,
  ): Promise<SubAgentOutcome> {
    const chosen = await chooseSubAgent(this.dependencies, requested);
    if (chosen === undefined) {
      return this.blocked(requested, 'The project agent file for this task cannot be used');
    }
    // Every check below reads the narrowed task, never the requested one.
    const { task, preset } = chosen;
    const definitions = this.allowedDefinitions(task);
    if (definitions.length === 0) return this.blocked(task, 'No admitted tools match the task');
    const selection = this.modelSelection(task);
    const thread = await this.dependencies.backend().createThread({
      title: `[${task.role}] ${task.goal.slice(0, 120)}`,
      routingMode: selection.provider === 'AUTO' ? 'AUTO' : 'MANUAL_MODEL',
      ...(selection.provider === 'AUTO' ? {} : { preferredProvider: selection.provider }),
      ...(selection.model === 'AUTO' ? {} : { preferredModel: selection.model }),
    });
    const telemetry = this.telemetry();
    // The board is answered inside the scope rather than by the parent router,
    // because the caller's identity has to come from the task being run. An
    // agent that could name itself could post as another, and a warning
    // attributed to the security reviewer carries weight it did not earn.
    const board = new AgentBoardToolExecutor({
      read: () => this.dependencies.board.read(),
      write: (next) => {
        this.dependencies.board.write(next);
      },
      callerTaskId: () => task.taskId,
    });
    // Same reasoning as the board: the sender is the task being run, never a
    // name the model supplies.
    const messages = new AgentMailboxToolExecutor({
      read: () => this.dependencies.mailbox.read(),
      write: (next) => {
        this.dependencies.mailbox.write(next);
      },
      callerAddress: () => task.taskId,
    });
    const scopedExecutor = new ScopedSubAgentExecutor(
      task,
      this.dependencies.executor,
      telemetry,
      board,
      messages,
    );
    const runtime = new RuntimeRunService({
      clock: { now: Date.now },
      currentEpochs: this.dependencies.currentEpochs,
      // The nested run's own events are not shown, but a denial is only told here:
      // the backend hands a denied result to the model and sends no run.blocked.
      eventSink: {
        publishBatch: (events) => {
          if (events.some((event) => event.type === 'run.blocked')) telemetry.refused = true;
        },
      },
      executor: scopedExecutor,
      policy: new ScopedSubAgentPolicy(task, this.dependencies.policy),
      receiptId: () => `receipt:${randomUUID()}`,
      transport: this.dependencies.transport,
    });
    const requestId = `subagent:${randomUUID()}`;
    const research = this.dependencies.parentResearch?.();
    const receipt = await runtime.start({
      runId: `runtime:${randomUUID()}`,
      turnId: `turn:${randomUUID()}`,
      threadId: thread.id,
      clientRequestId: requestId,
      idempotencyKey: requestId,
      prompt: buildSubAgentPrompt(task, steering(), preset, this.dependencies.parentContext()),
      manifestHash: this.hash({ taskId: task.taskId, worktreeId: task.worktreeId }),
      toolCatalogHash: this.hash(definitions),
      provider: selection.provider,
      model: selection.model,
      epochs: task.epochs,
      definitions,
      ...(research === undefined ? {} : { carriers: research }),
      budget: {
        maxModelTurns: Math.min(100, Math.max(1, Math.ceil(task.budget.maxTokens / 4_096))),
        maxToolCalls: task.budget.maxToolCalls,
        maxToolRounds: Math.min(100, task.budget.maxToolCalls),
        maxRepairAttempts: 1,
        maxRuntimeMs: task.budget.maxRuntimeMs,
        maxOutputBytes: 16_777_216,
        maxToolResultBytes: 1_048_576,
      },
    });
    // Coordinator steering and messages from other agents share one queue and
    // one sequence, because the steering envelope demands a gapless counter.
    const queue: string[] = [];
    let sentSteering = 0;
    let steeringTaken = 0;
    let mailSeen = 0;
    await this.dependencies.stream.follow(
      receipt.runId,
      runtime,
      {
        onEvent: async (event) => {
          this.observe(event, telemetry);
          const steered = steering();
          queue.push(...steered.slice(steeringTaken));
          steeringTaken = steered.length;
          // A message is pushed into the running agent rather than left for it to
          // remember to poll, then acknowledged so `receive` does not repeat it.
          for (const mail of inboxFor(this.dependencies.mailbox.read(), task.taskId, mailSeen)) {
            queue.push(`Message from ${mail.from}: ${mail.text}`);
            mailSeen = mail.sequence;
          }
          this.dependencies.mailbox.write(
            acknowledge(this.dependencies.mailbox.read(), task.taskId, mailSeen),
          );
          while (sentSteering < queue.length) {
            const message = queue[sentSteering];
            if (message === undefined) break;
            await this.dependencies.transport.steer(
              receipt.runId,
              {
                schemaVersion: '2.0',
                steeringId: `steering:${randomUUID()}`,
                runId: receipt.runId,
                sequence: sentSteering,
                idempotencyKey: `steering-key:${randomUUID()}`,
                message,
                epochs: task.epochs,
                receivedAt: new Date().toISOString(),
              },
              signal,
            );
            sentSteering += 1;
          }
        },
      },
      signal,
    );
    sessionUsageAttribution.record({
      source: { kind: 'subagent', name: task.definitionName ?? task.role },
      model: attributionModelLabel(selection.provider, selection.model),
      tokens: totalOnlyTokens(telemetry.tokens),
    });
    return {
      taskId: task.taskId,
      ...this.verdict(telemetry),
      changedPaths: [...telemetry.changedPaths],
      tokens: telemetry.tokens,
      toolCalls: telemetry.toolCalls,
      modelTurns: telemetry.modelTurns,
      artifacts: [...telemetry.artifacts],
      findings: telemetry.findings,
      ...(telemetry.graph === undefined ? {} : { graph: telemetry.graph }),
    };
  }

  // `failed` is retried by the coordinator, so a refusal that left the task
  // unfinished is reported as `blocked`, which never is.
  private verdict(telemetry: SubAgentTelemetry): Pick<SubAgentOutcome, 'status' | 'blocker'> {
    const refused = telemetry.refused === true && telemetry.status === 'failed';
    const blocker =
      telemetry.blocker ?? (refused ? 'A tool call was denied, so the task stopped' : undefined);
    return {
      status: refused ? 'blocked' : telemetry.status,
      ...(blocker === undefined ? {} : { blocker }),
    };
  }

  private allowedDefinitions(task: SubAgentTask): readonly ToolDefinition[] {
    const allowed = new Set(task.tools);
    // The board is not in the parent's catalogue: it only means anything inside
    // a graph, and offering it to a run with no siblings would be a tool whose
    // reads are always empty.
    const board = allowed.has(agentBoardToolDefinition.name) ? [agentBoardToolDefinition] : [];
    // Also answered inside the scope, so it is offered from here and kept out of
    // the parent's list below: the parent's copy would speak as `main`.
    const mail = allowed.has(agentMailboxToolDefinition.name) ? [agentMailboxToolDefinition] : [];
    return [
      ...board,
      ...mail,
      ...this.dependencies
        .definitions()
        .filter(
          (definition) =>
            allowed.has(definition.name) &&
            !/(?:elevat|publish)/iu.test(definition.name) &&
            ![
              'runtime.agents',
              'runtime.integration',
              'runtime.flagship',
              agentMailboxToolDefinition.name,
            ].includes(definition.name),
        ),
    ];
  }

  private modelSelection(task: SubAgentTask): {
    readonly provider: string;
    readonly model: string;
  } {
    const combined = task.modelPolicy.allowedModels.find((candidate) => candidate.includes('/'));
    if (combined !== undefined) {
      const separator = combined.indexOf('/');
      return { provider: combined.slice(0, separator), model: combined.slice(separator + 1) };
    }
    return {
      provider: task.modelPolicy.allowedProviders[0] ?? 'AUTO',
      model: task.modelPolicy.allowedModels[0] ?? 'AUTO',
    };
  }

  private observe(event: RuntimeEvent, telemetry: SubAgentTelemetry): void {
    if (event.type === 'tool.requested') telemetry.toolCalls += 1;
    const inputTokens = event.payload.inputTokens;
    const outputTokens = event.payload.outputTokens;
    if (typeof inputTokens === 'number') telemetry.tokens += inputTokens;
    if (typeof outputTokens === 'number') telemetry.tokens += outputTokens;
    const usage = event.payload.usage;
    if (usage !== null && typeof usage === 'object' && 'modelTurns' in usage) {
      const modelTurns = usage.modelTurns;
      if (typeof modelTurns === 'number')
        telemetry.modelTurns = Math.max(telemetry.modelTurns, modelTurns);
    }
    if (event.type === 'run.completed') telemetry.status = 'succeeded';
    if (event.type === 'run.cancelled') telemetry.status = 'cancelled';
    if (isFailureEnding(event.type)) {
      telemetry.status = subAgentEndStatus(event.payload);
      telemetry.blocker = describeSubAgentFailure(event.payload);
    }
  }

  private telemetry(): SubAgentTelemetry {
    return {
      changedPaths: new Set(),
      artifacts: new Set(),
      findings: [],
      tokens: 0,
      toolCalls: 0,
      modelTurns: 0,
      status: 'failed',
    };
  }

  private blocked(task: SubAgentTask, blocker: string): SubAgentOutcome {
    return {
      taskId: task.taskId,
      status: 'blocked',
      changedPaths: [],
      tokens: 0,
      toolCalls: 0,
      artifacts: [],
      findings: [],
      blocker,
    };
  }

  private hash(value: unknown): string {
    return `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
  }
}

/** @internal Exported for direct policy-boundary regression coverage. */
export class ScopedSubAgentExecutor implements RuntimeToolExecutorPort {
  constructor(
    private readonly task: SubAgentTask,
    private readonly delegate: RuntimeToolExecutorPort,
    private readonly telemetry: SubAgentTelemetry,
    private readonly board?: RuntimeToolExecutorPort,
    private readonly messages?: RuntimeToolExecutorPort,
  ) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (!this.task.tools.includes(invocation.toolName)) throw new Error('Sub-agent tool is denied');
    // Answered here, before the delegate, because the parent's router has no
    // way to know which task is calling.
    if (invocation.toolName === agentBoardToolDefinition.name && this.board !== undefined) {
      return this.board.execute(invocation, signal);
    }
    if (invocation.toolName === agentMailboxToolDefinition.name && this.messages !== undefined) {
      return this.messages.execute(invocation, signal);
    }
    if (/(?:push|publish|elevat)/iu.test(`${invocation.toolName}.${invocation.operation}`)) {
      throw new Error('Sub-agents cannot push, publish, or elevate');
    }
    if (
      invocation.toolName === 'workspace.git' &&
      ![
        'status',
        'diff',
        'log',
        'blame',
        'branches',
        'tags',
        'remotes',
        'worktrees',
        'conflicts',
        'submodules',
        'topology',
        'pr-readiness',
      ].includes(invocation.operation) &&
      !(
        this.task.role === 'integrator' &&
        ['stage', 'unstage', 'commit'].includes(invocation.operation)
      )
    ) {
      throw new Error('Sub-agent Git mutation must be performed by the integrator');
    }
    this.assertRoot(invocation);
    this.captureWrites(invocation);
    this.captureFindings(invocation);
    this.captureArtifact(invocation);
    const output = await this.delegate.execute(invocation, signal);
    this.capturePlanGraph(invocation, output);
    return output;
  }

  private assertRoot(invocation: ToolInvocation): void {
    this.assertBoundRoots(invocation.arguments);
  }

  private assertBoundRoots(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) this.assertBoundRoots(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (
        ['rootKey', 'cwdRootKey', 'targetWorktreeId'].includes(key) &&
        typeof child === 'string' &&
        child !== this.task.worktreeId
      ) {
        throw new Error('Sub-agent attempted to leave its worktree');
      }
      this.assertBoundRoots(child);
    }
  }

  /**
   * Collects what a reviewer sub-agent reported, from the call it made.
   *
   * Reviewer roles were enum labels with nothing behind them: a reviewer wrote
   * its conclusions into prose, so the parent could not count them, merge them
   * with another reviewer's, or decide whether they blocked. The findings are
   * in the invocation arguments, exactly as writes are, so they are captured
   * the same way and reach the parent on the outcome.
   *
   * A malformed report is dropped rather than failing the task. A reviewer that
   * found something real and described one finding badly should still deliver
   * the rest, and the tool call itself will report the validation error.
   */
  private captureFindings(invocation: ToolInvocation): void {
    if (invocation.toolName !== 'workspace.quality' || invocation.operation !== 'report') return;
    const parsed = findingsSchema.safeParse(invocation.arguments.findings);
    if (!parsed.success) return;
    for (const finding of parsed.data) this.telemetry.findings.push(finding);
  }

  private captureWrites(invocation: ToolInvocation): void {
    if (invocation.toolName !== 'workspace.files' || invocation.arguments.transaction === undefined)
      return;
    const transaction = fileTransactionSchema.parse(invocation.arguments.transaction);
    const checkedPaths = transaction.operations.flatMap((operation) => {
      if (operation.rootKey !== this.task.worktreeId)
        throw new Error('Sub-agent transaction targeted another worktree');
      return 'destination' in operation
        ? [operation.path, operation.destination]
        : [operation.path];
    });
    if (checkedPaths.some((path) => !this.task.writeSet.includes(path)))
      throw new Error('Sub-agent write is outside its lease');
    for (const path of checkedPaths) this.telemetry.changedPaths.add(path);
  }

  private captureArtifact(invocation: ToolInvocation): void {
    for (const candidate of [invocation.arguments.artifactPath, invocation.arguments.output]) {
      if (typeof candidate === 'string') this.addArtifact(candidate);
      if (candidate !== null && typeof candidate === 'object' && 'path' in candidate) {
        const path = candidate.path;
        if (typeof path === 'string') this.addArtifact(path);
      }
    }
  }

  // Evidence references are bounded min(1).max(2000) by the flagship snapshot
  // schema. A sub-agent controls these strings, so an empty or oversized one
  // would otherwise throw during checkpoint persistence and discard the run.
  private addArtifact(candidate: string): void {
    const artifact = candidate.trim();
    if (artifact.length > 0 && artifact.length <= 2_000) this.telemetry.artifacts.add(artifact);
  }

  private capturePlanGraph(invocation: ToolInvocation, output: RuntimeToolExecutionOutput): void {
    if (invocation.toolName !== 'workspace.planning' || invocation.operation !== 'validate') return;
    const graph = subAgentGraphSchema.safeParse(output.structured?.graph);
    if (graph.success) this.telemetry.graph = graph.data;
  }
}

/** @internal Exported for direct policy-boundary regression coverage. */
export class ScopedSubAgentPolicy implements RuntimeToolPolicyPort {
  constructor(
    private readonly task: SubAgentTask,
    private readonly delegate: RuntimeToolPolicyPort,
  ) {}

  async evaluate(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolPolicyDecision> {
    if (this.risk(invocation) > this.ceiling()) {
      return { decision: 'deny', code: 'SUB_AGENT_RISK_CEILING', message: 'Risk ceiling exceeded' };
    }
    return this.delegate.evaluate(invocation, signal);
  }

  private ceiling(): number {
    return { R0: 0, R1: 1, R2: 2, R3: 3 }[this.task.riskCeiling];
  }

  private risk(invocation: ToolInvocation): number {
    // Named by what it reads, not by what it does: it opens a network session.
    if (invocation.toolName === SSH_READ_TOOL_NAME) return 3;
    const identity = `${invocation.toolName}.${invocation.operation}`;
    if (/(?:delete|remove|push|publish|elevat|migration-apply|compose-down)/iu.test(identity))
      return 4;
    if (
      /(?:create|update|patch|rename|copy|mkdir|artifact|commit|stage|merge|rebase|cherry-pick|revert|build|pull|run|exec|start|stop|restart)/iu.test(
        identity,
      )
    )
      return 3;
    if (/(?:browser|process|container|database|command|network)/iu.test(identity)) return 2;
    return 0;
  }
}
