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
  type PolicyRequest,
  type PolicySubject,
} from '../core/policy-v2';
import { APPROVAL_CAPABILITY_TTL_MS } from '../core/run-approval-receipt.constants';
import {
  classifiedOperation,
  UNCLASSIFIED_OPERATION,
} from '../core/runtime/runtime-operation-classification';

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
  readonly approve: (request: PolicyRequest, signal?: AbortSignal) => Promise<boolean>;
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
  })
  .loose();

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
 * request is its method and URL, and for workspace.command it is the executable
 * and its arguments.
 */
function subjectCommand(
  tool: string,
  parsed: z.infer<typeof pathBearingArgumentsSchema>,
): string | undefined {
  if (parsed.script !== undefined) return parsed.script.slice(0, 8_192);
  if (tool === 'http.request' && parsed.method !== undefined && parsed.url !== undefined) {
    return `${parsed.method.toUpperCase()} ${parsed.url}`.slice(0, 8_192);
  }
  if (parsed.executable === undefined) return undefined;
  return [parsed.executable, ...(parsed.arguments ?? [])].join(' ').slice(0, 8_192);
}

function subjectPaths(parsed: z.infer<typeof pathBearingArgumentsSchema>): string[] {
  const paths = new Set<string>();
  if (parsed.path !== undefined) paths.add(parsed.path);
  for (const value of parsed.paths ?? []) paths.add(value);
  for (const operation of parsed.transaction?.operations ?? []) {
    if (operation.path !== undefined) paths.add(operation.path);
    if (operation.destination !== undefined) paths.add(operation.destination);
  }
  return [...paths];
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
  const command = subjectCommand(invocation.toolName, parsed.data);
  return {
    ...base,
    paths: subjectPaths(parsed.data),
    domains: subjectDomains(parsed.data),
    ...(command === undefined ? {} : { command }),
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
  private readonly capabilities = new Map<string, string>();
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
    const decision = evaluatePolicyV2(
      request,
      await this.projectPolicy.load(),
      this.context.organizationPolicy(),
    );
    if (decision.outcome === 'deny') {
      return {
        decision: 'deny',
        code: decision.code,
        message: 'Runtime policy denied this effect.',
      };
    }
    if (decision.outcome === 'ask') {
      return this.askUser(invocation, request, decision.code, signal);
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
    const approved = await this.context.approve(request, signal);
    const decidedAt = Date.now();
    if (!approved) {
      // An aborted wait is a card withdrawn because the run stopped, not the user's answer.
      if (signal?.aborted !== true) {
        await this.recordReceipt(receiptFor(invocation, request, 'denied', decidedAt));
      }
      return { decision: 'deny', code: 'USER_DENIED', message: 'The user denied this effect.' };
    }
    signal?.throwIfAborted();
    this.capabilities.set(
      invocation.invocationId,
      this.issuer.issue(request, APPROVAL_CAPABILITY_TTL_MS),
    );
    await this.recordReceipt(receiptFor(invocation, request, 'approved', decidedAt));
    signal?.throwIfAborted();
    return allowed(code);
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
    if (token === undefined) return;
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
