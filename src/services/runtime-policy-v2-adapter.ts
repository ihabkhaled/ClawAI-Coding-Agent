import { createHash, randomBytes } from 'node:crypto';

import { z } from 'zod';

import { mcpPolicySubject } from '../core/mcp/mcp-policy-classification';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import {
  clampToOrganizationFloor,
  organizationCeilingOf,
} from '../core/organization-permission-floor';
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

import type { PermissionMode } from '../core/permission-policy.types';
import type { ProjectPolicy } from '../core/policy-v2';
import type {
  ApprovalReceipt,
  ApprovalReceiptFailureReporter,
  ApprovalReceiptSink,
} from '../core/run-approval-receipt.types';
import type { OperationClassification } from '../core/runtime/runtime-operation-classification';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeToolPolicyDecision, RuntimeToolPolicyPort } from './runtime-tool-dispatcher';

interface RuntimePolicyContext {
  readonly accountId: () => string;
  readonly backendOrigin: () => string;
  readonly workspaceId: () => string;
  readonly workspaceRoot: () => string;
  readonly mode: () => PermissionMode;
  readonly workspaceTrusted: () => boolean;
  readonly userPresent: () => boolean;
  /** Undefined when no organization constrains this user, or the backend is older. */
  readonly organizationPolicy: () => unknown;
  /** The workspace repository as `host/owner/name`, for organization trust lists. */
  readonly repository?: () => string | undefined;
  /** Extra text for the card only, such as what an MCP server would start. Rules never see it. */
  readonly describeApproval?: (invocation: ToolInvocation) => Promise<string | undefined>;
  readonly approve: (
    request: PolicyRequest,
    signal?: AbortSignal,
    detail?: string,
  ) => Promise<boolean>;
}

export interface RuntimeProjectPolicyPort {
  load(): Promise<ProjectPolicy>;
}

const mode = (value: PermissionMode): PolicyRequest['mode'] => {
  if (value === 'PLAN') return 'PLAN';
  if (value === 'AUTO_EDIT' || value === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  if (value === 'AUTONOMOUS_SCOPED' || value === 'BYPASS_PERMISSIONS') return 'AUTONOMOUS_SCOPED';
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

/**
 * What a project rule may match on: the tool, the operation, the paths the
 * call names and the command it would run.
 *
 * Paths are collected from the argument shapes the tools actually use rather
 * than by walking the whole object, so a rule matches what the call will touch
 * and not an unrelated string that happens to look like a path.
 */
// The argument shapes that name a path. Parsing them beats walking the object:
// a rule then matches what the call will touch, not an unrelated string that
// happens to look like a path, and nothing is read off an `any`.
const pathBearingArgumentsSchema = z
  .object({
    path: z.string().min(1).max(4_096).optional(),
    paths: z.array(z.string().min(1).max(4_096)).max(1_000).optional(),
    transaction: z
      .object({
        operations: z
          .array(
            z
              .object({
                path: z.string().min(1).max(4_096).optional(),
                destination: z.string().min(1).max(4_096).optional(),
              })
              .loose(),
          )
          .max(1_000)
          .optional(),
      })
      .loose()
      .optional(),
    executable: z.string().min(1).max(4_096).optional(),
    arguments: z.array(z.string().max(32_768)).max(1_000).optional(),
    url: z.string().min(1).max(4_096).optional(),
    script: z.string().min(1).max(32_768).optional(),
    method: z.string().min(1).max(16).optional(),
    executablePath: z.string().min(1).max(4_096).optional(),
    // No `.min(1)`: an empty cwd is just a path rule with nothing to match,
    // never a reason for the whole subject to fail to parse and fall back to
    // one with no paths or command at all (see `policySubject`).
    cwd: z.string().max(4_096).optional(),
    data: z.string().max(65_536).optional(),
    lines: z.number().int().optional(),
    host: z.string().max(255).optional(),
    service: z.string().max(255).optional(),
  })
  .loose();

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
  if (!isProcess && invocation.toolName !== MCP_TOOL_NAME) return false;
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

function denied(code: string): RuntimeToolPolicyDecision {
  return { decision: 'deny', code, message: 'Runtime policy denied this effect.' };
}

/** The request as the person sees it. Rules and the capability keep the original. */
function approvalRequest(invocation: ToolInvocation, request: PolicyRequest): PolicyRequest {
  const command = processApprovalText(invocation) ?? serverLogApprovalText(invocation, request);
  if (command === undefined || request.subject === undefined) return request;
  return { ...request, subject: { ...request.subject, command } };
}

/**
 * The hosts a call names, for domain rules to match against.
 *
 * Parsed with the URL parser rather than a pattern, so `https://evil.test/#a.trusted.test`
 * yields `evil.test` and not the host someone hoped a reader would see. A URL
 * that does not parse contributes nothing: the tool's own guard is what
 * rejects it, and inventing a host here would be inventing a policy subject.
 */
function subjectDomains(parsed: z.infer<typeof pathBearingArgumentsSchema>): string[] {
  if (parsed.url === undefined) return [];
  try {
    return [new URL(parsed.url).hostname.toLowerCase()];
  } catch {
    return [];
  }
}

/**
 * The command a rule matches on. A shell script is the command itself, an HTTP
 * request is its method and URL, for workspace.command and workspace.process it
 * is the executable and its arguments, and for a process write it is the data.
 */
function subjectCommand(
  tool: string,
  operation: string,
  parsed: z.infer<typeof pathBearingArgumentsSchema>,
): string | undefined {
  if (tool === SSH_READ_TOOL_NAME) {
    return ['ssh', parsed.host, operation, parsed.service].filter(Boolean).join(' ');
  }
  if (parsed.script !== undefined) return parsed.script;
  if (tool === 'http.request' && parsed.method !== undefined && parsed.url !== undefined) {
    return `${parsed.method.toUpperCase()} ${parsed.url}`;
  }
  if (tool === PROCESS_TOOL_NAME && parsed.data !== undefined) return parsed.data;
  const executable = tool === PROCESS_TOOL_NAME ? parsed.executablePath : parsed.executable;
  if (executable === undefined) return undefined;
  return [executable, ...(parsed.arguments ?? [])].join(' ');
}

function subjectPaths(parsed: z.infer<typeof pathBearingArgumentsSchema>): string[] {
  const paths = new Set<string>();
  if (parsed.path !== undefined) paths.add(parsed.path);
  if (parsed.cwd !== undefined && parsed.cwd !== '') paths.add(parsed.cwd);
  for (const value of parsed.paths ?? []) paths.add(value);
  for (const operation of parsed.transaction?.operations ?? []) {
    if (operation.path !== undefined) paths.add(operation.path);
    if (operation.destination !== undefined) paths.add(operation.destination);
  }
  return [...paths];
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

/**
 * What a project rule may match on: the tool, the operation, the paths the
 * call names and the command it would run.
 *
 * Malformed arguments yield a subject with no paths rather than throwing. The
 * tool's own schema is what rejects them; refusing to classify here would turn
 * a bad argument into a policy failure.
 */
function policySubject(invocation: ToolInvocation): PolicySubject {
  if (invocation.toolName === MCP_TOOL_NAME) {
    return mcpPolicySubject(invocation.operation, invocation.toolName, invocation.arguments);
  }
  const parsed = pathBearingArgumentsSchema.safeParse(invocation.arguments);
  const base = { tool: invocation.toolName, operation: invocation.operation };
  if (!parsed.success) return { ...base, paths: [], domains: [] };
  const command = subjectCommand(invocation.toolName, invocation.operation, parsed.data);
  return {
    ...base,
    paths: subjectPaths(parsed.data),
    domains: subjectDomains(parsed.data),
    ...(command === undefined ? {} : { command: command.slice(0, POLICY_COMMAND_CHARACTERS) }),
  };
}

function allowed(code: string): RuntimeToolPolicyDecision {
  return { decision: 'allow', code, message: 'Runtime policy allowed this effect.' };
}

/** Ids, the hash, the tool and the answer. Never the arguments or the capability. */
function receiptFor(
  invocation: ToolInvocation,
  request: PolicyRequest,
  decision: ApprovalReceipt['decision'],
  decidedAt: number,
): ApprovalReceipt {
  const base = {
    invocationRunId: invocation.runId,
    invocationId: invocation.invocationId,
    invocationHash: request.invocationHash,
    toolName: invocation.toolName,
    operation: invocation.operation,
    decidedBy: 'user' as const,
    decidedAt: new Date(decidedAt).toISOString(),
  };
  if (decision === 'denied') return { ...base, decision };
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
  private receipts:
    | { readonly sink: ApprovalReceiptSink; readonly onFailure: ApprovalReceiptFailureReporter }
    | undefined;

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
  ): () => void {
    const attached = { sink, onFailure };
    this.receipts = attached;
    return () => {
      if (this.receipts === attached) this.receipts = undefined;
    };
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
      mode: this.effectiveMode(),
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
    if (outrunsCommandRules(invocation, project, organization)) {
      return denied('COMMAND_TOO_LONG_FOR_RULES');
    }
    if (
      decision.outcome === 'ask' ||
      processSetsEnvironment(invocation) ||
      subjectCouldNotBeClassified(invocation)
    ) {
      const code =
        decision.outcome === 'ask'
          ? decision.code
          : processSetsEnvironment(invocation)
            ? 'PROCESS_ENVIRONMENT_NOT_PRE_APPROVED'
            : 'SUBJECT_NOT_CLASSIFIABLE';
      return this.askUser(invocation, request, code, signal);
    }
    signal?.throwIfAborted();
    return allowed(decision.code);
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
    signal: AbortSignal | undefined,
  ): Promise<RuntimeToolPolicyDecision> {
    const detail = await this.context.describeApproval?.(invocation);
    signal?.throwIfAborted();
    const card = approvalRequest(invocation, request);
    if (cannotBeShown(invocation, card, detail)) {
      return {
        decision: 'deny',
        code: 'APPROVAL_NOT_SHOWABLE',
        message:
          'The approval card cannot show all of this call. Make it shorter, or pass long or secret values in a file.',
      };
    }
    const approved =
      detail === undefined
        ? await this.context.approve(card, signal)
        : await this.context.approve(card, signal, detail);
    const decidedAt = Date.now();
    if (!approved) {
      // An aborted wait is a card withdrawn because the run stopped, not the user's answer.
      if (signal?.aborted !== true) {
        await this.recordReceipt(receiptFor(invocation, request, 'denied', decidedAt));
      }
      return { decision: 'deny', code: 'USER_DENIED', message: 'The user denied this effect.' };
    }
    signal?.throwIfAborted();
    this.rememberCapability(
      invocation.invocationId,
      this.issuer.issue(request, APPROVAL_CAPABILITY_TTL_MS),
    );
    await this.recordReceipt(receiptFor(invocation, request, 'approved', decidedAt));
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
    const target = this.receipts;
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
    const subject = policySubject(invocation);
    return repository === undefined ? subject : { ...subject, repository };
  }

  /**
   * The configured mode, held under the organization's ceiling (ADR 0003).
   *
   * Clamped here as well as at selection: a mode written straight into
   * settings.json, or chosen before the organization tightened its policy,
   * never reaches the evaluator above the ceiling.
   */
  private effectiveMode(): PolicyRequest['mode'] {
    return mode(
      clampToOrganizationFloor(
        this.context.mode(),
        organizationCeilingOf(this.context.organizationPolicy()),
      ),
    );
  }

  consumeCapability(invocation: ToolInvocation): void {
    const token = this.capabilities.get(invocation.invocationId);
    if (token === undefined) {
      if (this.evictedCapabilities.delete(invocation.invocationId)) {
        throw new Error('This approval was shown too long ago to still be trusted. Ask again.');
      }
      return;
    }
    const classification = classify(invocation);
    const request: PolicyRequest = {
      runId: invocation.runId,
      invocationHash: `sha256:${createHash('sha256').update(JSON.stringify(invocation)).digest('hex')}`,
      mode: this.effectiveMode(),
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
