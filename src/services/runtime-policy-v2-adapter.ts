import { createHash, randomBytes } from 'node:crypto';

import { z } from 'zod';

import { approvalArgumentHash } from '../core/approval-card';
import { modeUnderPolicy } from '../core/bypass-permissions';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import { mayRepeat } from '../core/plain-read';
import { ruleMatches } from '../core/policy-rule-match';
import {
  evaluatePolicyV2,
  OneShotCapabilityIssuer,
  organizationPolicySchema,
  type PolicyRequest,
  type PolicySubject,
} from '../core/policy-v2';
import {
  APPROVAL_INVISIBLE_CHARACTERS,
  APPROVAL_PREVIEW_CHARACTERS,
  POLICY_COMMAND_CHARACTERS,
  PROCESS_TOOL_NAME,
} from '../core/process-tool.constants';
import { redactText } from '../core/redaction';
import {
  APPROVAL_CAPABILITY_TTL_MS,
  POLICY_EVICTED_CAPABILITY_RETENTION_MS,
  POLICY_MAX_PENDING_CAPABILITIES,
} from '../core/run-approval-receipt.constants';
import {
  classifiedOperation,
  UNCLASSIFIED_OPERATION,
} from '../core/runtime/runtime-operation-classification';
import { SSH_READ_TOOL_NAME } from '../core/ssh-read.constants';

import { RuntimeAutoReviewGate } from './runtime-auto-review-gate';
import { protectedTargetsFirst, protectedTargetsOf } from './runtime-policy-v2-adapter-protected';
import {
  pathBearingArgumentsSchema,
  policySubject,
  subjectCommand,
  subjectRoots,
} from './runtime-policy-v2-adapter-subject';
import { followsWebText, noteWebText, webTextCard } from './runtime-policy-v2-adapter-web';

import type { PermissionMode } from '../core/permission-policy.types';
import type { PolicyRule, PolicyV2Decision, ProjectPolicy } from '../core/policy-v2';
import type {
  ApprovalReceipt,
  ApprovalReceiptFailureReporter,
  ApprovalReceiptSink,
} from '../core/run-approval-receipt.types';
import type { OperationClassification } from '../core/runtime/runtime-operation-classification';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeProtectedPathContext } from './runtime-policy-v2-adapter-protected';
import type { RuntimeToolPolicyDecision, RuntimeToolPolicyPort } from './runtime-tool-dispatcher';

interface RuntimePolicyContext extends RuntimeProtectedPathContext {
  readonly accountId: () => string;
  readonly backendOrigin: () => string;
  readonly workspaceId: () => string;
  /** `runId` is the run that asks: a Plan run stays Plan whatever the window switches to. */
  readonly mode: (runId?: string) => PermissionMode;
  readonly workspaceTrusted: () => boolean;
  readonly userPresent: () => boolean;
  /** Undefined when no organization constrains this user, or the backend is older. */
  readonly organizationPolicy: () => unknown;
  /** The workspace repository as `host/owner/name`, for organization trust lists. */
  readonly repository?: () => string | undefined;
  /** Extra text for the card only, such as what an MCP server would start. Rules never see it. */
  readonly describeApproval?: (invocation: ToolInvocation) => Promise<string | undefined>;
  /** Puts a file change up for review around the question; absent, the question is asked bare. */
  readonly reviewEdit?: (
    invocation: ToolInvocation,
    signal: AbortSignal | undefined,
    ask: () => Promise<boolean>,
  ) => Promise<boolean>;
  /** True when a user hook refuses this approval; asked before a reviewer so its refusal is final. */
  readonly hookRefuses?: (
    request: PolicyRequest,
    signal?: AbortSignal,
    runId?: string,
    callId?: string,
  ) => Promise<boolean>;
  /** The conversation's run id behind a helper agent's own; absent, every id is its own. */
  readonly ownerRun?: (runId: string) => string;
  /** The conversation a run belongs to, so web text read earlier in it still counts. */
  readonly threadOfRun?: (runId: string) => string | undefined;
  /** `runId` is the run that asked, so several runs in one window each get their own card. */
  readonly approve: (
    request: PolicyRequest,
    signal?: AbortSignal,
    detail?: string,
    hookChecked?: true,
    runId?: string,
    callId?: string,
  ) => Promise<boolean>;
}

export interface RuntimeProjectPolicyPort {
  load(): Promise<ProjectPolicy>;
}

const mode = (value: PermissionMode): PolicyRequest['mode'] => {
  if (value === 'PLAN') return 'PLAN';
  if (value === 'AUTO_EDIT' || value === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  if (value === 'AUTONOMOUS_SCOPED') return 'AUTONOMOUS_SCOPED';
  if (value === 'BYPASS_PERMISSIONS') return 'BYPASS_PERMISSIONS';
  if (value === 'ENTERPRISE_LOCKED') return 'ENTERPRISE_LOCKED';
  return 'ASK';
};

/**
 * The risk class and effect of one invocation, from the explicit table in
 * `runtime-operation-classification.ts`. An operation missing from it is an
 * irreversible local mutation that always asks, never a quiet read.
 */
export function classify(invocation: ToolInvocation): OperationClassification {
  return classifiedOperation(invocation.toolName, invocation.operation) ?? UNCLASSIFIED_OPERATION;
}

/** What a `workspace.process` approval has to show beyond the command rules match on. */
const processApprovalSchema = z.object({
  executablePath: z.string().optional(),
  arguments: z.array(z.string()).default([]),
  cwdRootKey: z.string().default(''),
  cwd: z.string().default('.'),
  environment: z.record(z.string(), z.string()).default({}),
  data: z.string().optional(),
  receipt: z.object({ pid: z.number() }).optional(),
});

/**
 * The text a person approves for `workspace.process`: the program, where it runs,
 * the variables it is given (a value such as NODE_OPTIONS can be the whole
 * program) and every argument, or what is typed into a running one. Quoted and
 * escaped, so a value cannot pose as another line or reorder it.
 */
function processApprovalText(invocation: ToolInvocation): string | undefined {
  if (invocation.toolName !== PROCESS_TOOL_NAME) return undefined;
  const parsed = processApprovalSchema.safeParse(invocation.arguments);
  if (!parsed.success) return undefined;
  const input = parsed.data;
  const quoted = (value: string): string =>
    JSON.stringify(value).replace(
      APPROVAL_INVISIBLE_CHARACTERS,
      (character) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`,
    );
  if (invocation.operation === 'write' && input.data !== undefined) {
    const target = input.receipt === undefined ? [] : [`pid: ${String(input.receipt.pid)}`];
    return [...target, `data: ${quoted(input.data)}`].join('\n');
  }
  if (invocation.operation !== 'create' || input.executablePath === undefined) return undefined;
  return [
    `executablePath: ${quoted(input.executablePath)}`,
    `cwd: ${quoted(input.cwdRootKey)} ${quoted(input.cwd)}`,
    `environment: ${Object.entries(input.environment)
      .map(([name, value]) => `${quoted(name)}=${quoted(value)}`)
      .join(', ')}`,
    `arguments (${String(input.arguments.length)}):`,
    ...input.arguments.map(quoted),
  ].join('\n');
}

/** How many log lines leave the server is part of what is approved. */
function serverLogApprovalText(
  invocation: ToolInvocation,
  request: PolicyRequest,
): string | undefined {
  const command = request.subject?.command;
  if (invocation.toolName !== SSH_READ_TOOL_NAME || invocation.operation !== 'service-logs') {
    return undefined;
  }
  const lines = pathBearingArgumentsSchema.safeParse(invocation.arguments).data?.lines;
  return command === undefined ? undefined : `${command} (lines: ${String(lines ?? 100)})`;
}

/**
 * True when the card could not show all of what a process or MCP server would
 * run: too long for it, or text the redactor would blank while the raw value
 * is what runs. Such a call is refused rather than approved half seen.
 */
function cannotBeShown(
  invocation: ToolInvocation,
  card: PolicyRequest,
  detail: string | undefined,
): boolean {
  const isProcess = invocation.toolName === PROCESS_TOOL_NAME;
  // The full text of any other call is opened by the approval itself (`askWithFullText`); only a
  // process or an MCP server start must fit its card.
  if (!isProcess && (invocation.toolName !== MCP_TOOL_NAME || invocation.operation === 'call')) {
    return false;
  }
  const command = card.subject?.command ?? '';
  const text = detail === undefined ? command : `${command}\n${detail}`;
  if (text.length > APPROVAL_PREVIEW_CHARACTERS) return true;
  return isProcess && redactText(command) !== command;
}

/**
 * True when a command is too long to be matched whole and some rule matches on
 * commands: padding must not carry a forbidden part past the rule.
 */
function outrunsCommandRules(
  invocation: ToolInvocation,
  project: ProjectPolicy,
  organization: unknown,
): boolean {
  const imposed = organizationPolicySchema.safeParse(organization).data;
  const hasCommandRules =
    (imposed?.trust.commands.length ?? 0) > 0 ||
    [...project.rules, ...(imposed?.rules ?? [])].some((rule) => rule.commandGlob !== undefined);
  const parsed = pathBearingArgumentsSchema.safeParse(invocation.arguments);
  // Arguments a command rule exists to match, but that this schema could not
  // parse, are refused rather than let through unmatched: a parse failure must
  // never look safer than a command this long would have been.
  if (!parsed.success) return hasCommandRules;
  const command = subjectCommand(invocation.toolName, invocation.operation, parsed.data);
  if ((command?.length ?? 0) <= POLICY_COMMAND_CHARACTERS) return false;
  return hasCommandRules;
}

/**
 * True when the call's arguments did not parse into the path-bearing schema
 * at all, so `policySubject` fell back to a subject with no paths, domains or
 * command. A rule that would have denied or asked over that path or command
 * can never match an empty subject, which would otherwise let the request
 * default to whatever the mode allows. Routing it through approval instead
 * keeps a parse failure from being more permissive than a parse success.
 */
function subjectCouldNotBeClassified(invocation: ToolInvocation): boolean {
  if (invocation.toolName === MCP_TOOL_NAME) return false;
  return !pathBearingArgumentsSchema.safeParse(invocation.arguments).success;
}

/** Bypass with no written rule or trust list a call could slip past. */
function unruled(request: PolicyRequest, project: ProjectPolicy, organization: unknown): boolean {
  if (request.mode !== 'BYPASS_PERMISSIONS' || project.rules.length > 0) return false;
  const imposed = organizationPolicySchema.safeParse(organization).data;
  if (imposed === undefined) return true;
  const { commands, domains } = imposed.trust;
  return imposed.rules.length + commands.length + domains.length === 0;
}

function repeatableCard(card: PolicyRequest, repeatable: boolean): PolicyRequest {
  return !repeatable || card.subject === undefined
    ? card
    : { ...card, subject: { ...card.subject, repeatable: true } };
}

function denied(code: string): RuntimeToolPolicyDecision {
  return { decision: 'deny', code, message: 'Runtime policy denied this effect.' };
}

/** The request as the person sees it. Rules and the capability keep the original. */
function approvalRequest(invocation: ToolInvocation, original: PolicyRequest): PolicyRequest {
  const request = protectedTargetsFirst(original);
  const command = processApprovalText(invocation) ?? serverLogApprovalText(invocation, request);
  if (command === undefined || request.subject === undefined) return request;
  return { ...request, subject: { ...request.subject, command } };
}

/**
 * True for a `workspace.process create` that sets any environment variable.
 *
 * A command rule matches the executable and its arguments, never what it is
 * launched with: `NODE_OPTIONS`, `LD_PRELOAD`, `PATH` and the like can change
 * what actually runs underneath an otherwise-approved command. Rather than
 * guess which variable names are dangerous, any environment at all routes a
 * process create through the approval card, where it is shown in full.
 */
function processSetsEnvironment(invocation: ToolInvocation): boolean {
  if (invocation.toolName !== PROCESS_TOOL_NAME || invocation.operation !== 'create') {
    return false;
  }
  const parsed = processApprovalSchema.safeParse(invocation.arguments);
  return parsed.success && Object.keys(parsed.data.environment).length > 0;
}

function allowed(code: string): RuntimeToolPolicyDecision {
  return { decision: 'allow', code, message: 'Runtime policy allowed this effect.' };
}

/** The reviewer's own words are left out: they are a model's text, and the agent would read them. */
const REVIEWER_BLOCKED: RuntimeToolPolicyDecision = {
  decision: 'deny',
  code: 'REVIEWER_BLOCKED',
  message:
    'The safety reviewer blocked this call. Do not try to get around it: take a safer step, or ask the user.',
};

/** Ids, the hash, the tool and the answer. Never the arguments or the capability. */
function receiptFor(
  invocation: ToolInvocation,
  request: PolicyRequest,
  decision: ApprovalReceipt['decision'],
  decidedAt: number,
  decidedBy: ApprovalReceipt['decidedBy'] = 'user',
): ApprovalReceipt {
  const base = {
    invocationRunId: invocation.runId,
    invocationId: invocation.invocationId,
    invocationHash: request.invocationHash,
    argumentHash: approvalArgumentHash(invocation.arguments),
    toolName: invocation.toolName,
    operation: invocation.operation,
    decidedBy,
    decidedAt: new Date(decidedAt).toISOString(),
  };
  if (decision === 'denied') return { ...base, decision };
  if (decision === 'deferred') return { ...base, decision, decidedBy: 'reviewer' };
  return {
    ...base,
    decision,
    expiresAt: new Date(decidedAt + APPROVAL_CAPABILITY_TTL_MS).toISOString(),
  };
}

export class RuntimePolicyV2Adapter implements RuntimeToolPolicyPort {
  /** Invocation id to the one-shot capability its approval issued. */
  private readonly capabilities = new Map<string, string>();

  /**
   * Invocation id to when it was evicted from `capabilities` before
   * `consumeCapability` ran: refuse it there, never silently treat it as an
   * invocation that was never approved. Pruned by age
   * (`POLICY_EVICTED_CAPABILITY_RETENTION_MS`), never by count, so a burst of
   * approvals cannot push a still-relevant entry out, mirroring
   * `McpToolExecutor`'s `evicted` map in `mcp-tool-executor.ts`.
   */
  private readonly evictedCapabilities = new Map<string, number>();

  private readonly issuer = new OneShotCapabilityIssuer(randomBytes(32));
  /** Extra rules a feature holds over its own run; see `holdRules`. */
  private readonly heldRules = new Set<readonly PolicyRule[]>();

  /** Reviewed auto mode attaches here; empty, every question goes to the person. */
  readonly autoReview = new RuntimeAutoReviewGate();

  /** Where each run's decisions go; the entry without a run id serves any run. */
  private readonly receipts = new Set<{
    readonly sink: ApprovalReceiptSink;
    readonly onFailure: ApprovalReceiptFailureReporter;
    readonly runId: string | undefined;
  }>();

  constructor(
    private readonly context: RuntimePolicyContext,
    private readonly projectPolicy: RuntimeProjectPolicyPort,
  ) {}

  /**
   * Where the user's decisions are written while a run has a journal. Returns
   * the stop. With nothing attached, nothing is recorded.
   */
  recordApprovalsIn(
    sink: ApprovalReceiptSink,
    onFailure: ApprovalReceiptFailureReporter,
    runId?: string,
  ): () => void {
    const attached = { sink, onFailure, runId };
    // Without a run id this is the one journal in the window, as before.
    if (runId === undefined) {
      for (const old of this.receipts) if (old.runId === undefined) this.receipts.delete(old);
    }
    this.receipts.add(attached);
    return () => {
      this.receipts.delete(attached);
    };
  }

  /**
   * Holds extra rules over every call until the returned release is called. A
   * rule can only ask or deny, so this can tighten the policy and never loosen it.
   */
  holdRules(rules: readonly PolicyRule[]): () => void {
    const held = [...rules];
    this.heldRules.add(held);
    return () => {
      this.heldRules.delete(held);
    };
  }

  /** The strictest held rule matching a call that changes something. */
  private heldOutcome(request: PolicyRequest): PolicyRule['outcome'] | undefined {
    const { subject } = request;
    if (subject === undefined || request.effect === 'read') return undefined;
    const matched = [...this.heldRules].flat().filter((rule) => ruleMatches(rule, subject));
    if (matched.length === 0) return undefined;
    return matched.some((rule) => rule.outcome === 'deny') ? 'deny' : 'ask';
  }

  /** Why the user has to be asked, or undefined when the call may go ahead. */
  private askCode(
    invocation: ToolInvocation,
    decision: PolicyV2Decision,
    held: PolicyRule['outcome'] | undefined,
    nothingToGuard: boolean,
  ): string | undefined {
    if (decision.outcome === 'ask') return decision.code;
    if (held !== undefined) return 'RUN_RULE_APPROVAL_REQUIRED';
    // With no rule to slip past, the two guards below have nothing left to protect in bypass.
    if (nothingToGuard) return undefined;
    if (processSetsEnvironment(invocation)) return 'PROCESS_ENVIRONMENT_NOT_PRE_APPROVED';
    return subjectCouldNotBeClassified(invocation) ? 'SUBJECT_NOT_CLASSIFIABLE' : undefined;
  }

  async evaluate(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolPolicyDecision> {
    signal?.throwIfAborted();
    const classification = classify(invocation);
    const request: PolicyRequest = {
      runId: invocation.runId,
      invocationHash: `sha256:${createHash('sha256').update(JSON.stringify(invocation)).digest('hex')}`,
      mode: this.effectiveMode(invocation.runId),
      ...classification,
      scope: {
        accountId: this.context.accountId(),
        backendOrigin: this.context.backendOrigin(),
        workspaceId: this.context.workspaceId(),
        targetId: invocation.targetId,
        root: this.context.workspaceRoot(),
      },
      workspaceTrusted: this.context.workspaceTrusted(),
      userPresent: this.context.userPresent(),
      subject: this.subject(invocation),
    };
    const project = await this.projectPolicy.load();
    const organization = this.context.organizationPolicy();
    const decision = evaluatePolicyV2(request, project, organization);
    if (decision.outcome === 'deny') return denied(decision.code);
    const held = this.heldOutcome(request);
    if (held === 'deny') return denied('RUN_RULE_DENIED');
    const ruled = { ...project, rules: [...project.rules, ...[...this.heldRules].flat()] };
    if (outrunsCommandRules(invocation, ruled, organization)) {
      return denied('COMMAND_TOO_LONG_FOR_RULES');
    }
    const scope = this.webTextScope(invocation.runId);
    const fromWeb = followsWebText(request, scope);
    const code =
      this.askCode(invocation, decision, held, unruled(request, ruled, organization)) ??
      (fromWeb ? 'WEB_TEXT_APPROVAL_REQUIRED' : undefined);
    if (code !== undefined) {
      // Whatever else insists on a person must be named here: the mode's own code can hide it.
      const personRequired = fromWeb || held !== undefined || this.insists(request, project);
      const ask = { personRequired, fromWeb };
      return noteWebText(
        invocation,
        scope,
        await this.askUser(invocation, request, code, ask, signal),
      );
    }
    signal?.throwIfAborted();
    return noteWebText(invocation, scope, allowed(decision.code));
  }

  /** A helper agent's reading counts as its conversation's. */
  private webTextScope(runId: string): { owner: string; thread: string | undefined } {
    return {
      owner: this.context.ownerRun?.(runId) ?? runId,
      thread: this.context.threadOfRun?.(this.context.ownerRun?.(runId) ?? runId),
    };
  }

  private insists(request: PolicyRequest, project: ProjectPolicy): boolean {
    return (
      project.requireApproval.includes(request.effect) ||
      request.subject?.protectedPaths !== undefined
    );
  }

  /**
   * Puts the effect to the user. The receipt is written after the answer and
   * before the effect can run. It never changes the answer: if it cannot be
   * written, an approval stays an approval and a denial stays a denial.
   */
  private async askUser(
    invocation: ToolInvocation,
    request: PolicyRequest,
    code: string,
    { personRequired, fromWeb }: { personRequired: boolean; fromWeb: boolean },
    signal: AbortSignal | undefined,
  ): Promise<RuntimeToolPolicyDecision> {
    const detail = await this.context.describeApproval?.(invocation);
    signal?.throwIfAborted();
    const shown = webTextCard(approvalRequest(invocation, request), fromWeb);
    const card = repeatableCard(shown, mayRepeat(request, code, personRequired));
    if (cannotBeShown(invocation, card, detail)) {
      return {
        decision: 'deny',
        code: 'APPROVAL_NOT_SHOWABLE',
        message:
          'The approval card cannot show all of this call. Make it shorter, or pass long or secret values in a file.',
      };
    }
    const { approved, decidedBy } = await this.autoReview.decide(
      {
        invocation,
        request,
        code,
        // Only a security card (an MCP call) insists on a person; a long file or script is for the reviewer.
        personRequired:
          personRequired || (detail !== undefined && invocation.toolName === MCP_TOOL_NAME),
      },
      {
        refusedByHook: () =>
          this.context.hookRefuses?.(card, signal, invocation.runId, invocation.invocationId) ??
          Promise.resolve(false),
        askPerson: (hookChecked) => {
          const ask = (): Promise<boolean> =>
            this.context.approve(
              card,
              signal,
              detail,
              hookChecked === true ? true : undefined,
              invocation.runId,
              invocation.invocationId,
            );
          return this.context.reviewEdit?.(invocation, signal, ask) ?? ask();
        },
        leftToPerson: () =>
          this.recordReceipt(receiptFor(invocation, request, 'deferred', Date.now())),
      },
      signal,
    );
    const decidedAt = Date.now();
    if (!approved) {
      // An aborted wait is a card withdrawn because the run stopped, not the user's answer.
      if (signal?.aborted !== true) {
        await this.recordReceipt(receiptFor(invocation, request, 'denied', decidedAt, decidedBy));
      }
      if (decidedBy === 'reviewer') return REVIEWER_BLOCKED;
      return { decision: 'deny', code: 'USER_DENIED', message: 'The user denied this effect.' };
    }
    signal?.throwIfAborted();
    this.rememberCapability(
      invocation.invocationId,
      this.issuer.issue(request, APPROVAL_CAPABILITY_TTL_MS),
    );
    await this.recordReceipt(receiptFor(invocation, request, 'approved', decidedAt, decidedBy));
    signal?.throwIfAborted();
    return allowed(code);
  }

  private rememberCapability(invocationId: string, token: string): void {
    this.evictedCapabilities.delete(invocationId);
    this.capabilities.set(invocationId, token);
    const now = Date.now();
    for (const oldest of this.capabilities.keys()) {
      if (this.capabilities.size <= POLICY_MAX_PENDING_CAPABILITIES) break;
      this.capabilities.delete(oldest);
      // Evicted while still unconsumed: `consumeCapability` must refuse it, not treat it as never approved.
      this.evictedCapabilities.set(oldest, now);
    }
    for (const [staleId, evictedAt] of this.evictedCapabilities) {
      if (now - evictedAt <= POLICY_EVICTED_CAPABILITY_RETENTION_MS) break;
      this.evictedCapabilities.delete(staleId);
    }
  }

  private async recordReceipt(receipt: ApprovalReceipt): Promise<void> {
    const all = [...this.receipts];
    // A helper agent's answers belong to its conversation's journal.
    const owner = this.context.ownerRun?.(receipt.invocationRunId) ?? receipt.invocationRunId;
    const target =
      all.find((one) => one.runId === owner) ?? all.find((one) => one.runId === undefined);
    if (target === undefined) return;
    const { invocationRunId, invocationId, decision } = receipt;
    await Promise.resolve()
      .then(() => target.sink.recordApprovalReceipt(receipt))
      .catch(() => {
        target.onFailure({ invocationRunId, invocationId, decision });
      })
      // Even a failing reporter leaves the user's answer as it was.
      .catch(() => undefined);
  }

  private subject(invocation: ToolInvocation): PolicySubject {
    const repository = this.context.repository?.();
    const protectedPaths = this.protectedPaths(invocation);
    const isOtherRoot = this.context.isOtherRoot;
    const otherRoot =
      isOtherRoot !== undefined && subjectRoots(invocation.arguments).some(isOtherRoot);
    return {
      ...policySubject(invocation),
      ...(otherRoot ? { otherRoot } : {}),
      ...(repository === undefined ? {} : { repository }),
      ...(protectedPaths.length === 0 ? {} : { protectedPaths: [...protectedPaths] }),
    };
  }

  private protectedPaths(invocation: ToolInvocation): readonly string[] {
    return protectedTargetsOf(invocation, classify(invocation).effect, this.context);
  }

  /**
   * The configured mode, held under the organization's ceiling (ADR 0003).
   *
   * Clamped here as well as at selection: a mode written straight into
   * settings.json, or chosen before the organization tightened its policy,
   * never reaches the evaluator above the ceiling.
   */
  private effectiveMode(runId: string): PolicyRequest['mode'] {
    return mode(modeUnderPolicy(this.context.mode(runId), this.context.organizationPolicy()));
  }

  consumeCapability(invocation: ToolInvocation): void {
    const token = this.capabilities.get(invocation.invocationId);
    if (token === undefined) {
      if (this.evictedCapabilities.delete(invocation.invocationId)) {
        throw new Error('This approval was shown too long ago to still be trusted. Ask again.');
      }
      // Nothing was asked, so the target was not protected then. A link moved in
      // between, or a second run of one approval, must not make it so now.
      if (
        this.effectiveMode(invocation.runId) !== 'BYPASS_PERMISSIONS' &&
        this.protectedPaths(invocation).length
      ) {
        throw new Error('This would change a protected file that nobody approved. Ask again.');
      }
      return;
    }
    const classification = classify(invocation);
    const request: PolicyRequest = {
      runId: invocation.runId,
      invocationHash: `sha256:${createHash('sha256').update(JSON.stringify(invocation)).digest('hex')}`,
      mode: this.effectiveMode(invocation.runId),
      ...classification,
      scope: {
        accountId: this.context.accountId(),
        backendOrigin: this.context.backendOrigin(),
        workspaceId: this.context.workspaceId(),
        targetId: invocation.targetId,
        root: this.context.workspaceRoot(),
      },
      workspaceTrusted: this.context.workspaceTrusted(),
      userPresent: this.context.userPresent(),
      subject: this.subject(invocation),
    };
    this.issuer.consume(token, request);
    this.capabilities.delete(invocation.invocationId);
  }
}
