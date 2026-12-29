import { createHash, randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { enforcedPermissionMode } from '../core/agent-mode';
import { browserAllowedOrigins } from '../core/browser-origins';
import { bypassActive, bypassableApprovals } from '../core/bypass-permissions';
import { flagshipHostIdentityHash } from '../core/flagship-delivery';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import { PROCESS_TOOL_NAME } from '../core/process-tool.constants';
import { searchExclusion } from '../core/searchable-path';
import { browserToolDefinition } from '../infrastructure/browser-tool-executor';

import { userProtectedPaths } from './feature-settings';
import {
  approvalPreviewText,
  describeRuntimeEffect,
  runtimeApprovalDetail,
} from './runtime-approval-card';
import { askWithFullText } from './runtime-approval-document';
import { isReviewableEdit } from './runtime-edit-review';
import { sendInSteeringOrder } from './runtime-steering-sender';
import { TargetAwareToolRouter } from './target-aware-tool-router';

import type { ApprovalBroker } from '../core/approval-broker';
import type { BrowserScope } from '../core/browser-operation';
import type { ExtensionState } from '../core/extension-state';
import type { PermissionMode } from '../core/permission-policy.types';
import type { ProjectPolicy } from '../core/policy-v2';
import type { PolicyRequest } from '../core/policy-v2';
import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type { ConfigurationService, RuntimeConfiguration } from './configuration-service';
import type { ExecutionTargetRegistry } from './execution-target-registry';
import type { GitAgentService } from './git-agent-service';
import type { LifecycleEventPort } from './lifecycle-hook.types';
import type { McpToolRegistration } from './mcp-registration.types';
import type { RuntimeRunService } from './runtime-run-service';
import type { RuntimeStudioRuns } from './runtime-studio-runs';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { RuntimeToolRouter } from './runtime-tool-router';
import type { WorkspaceScopeService } from './workspace-scope-service';

/**
 * `notify` tells the run that asked for this effect that it is now waiting on a
 * human, and what the answer was. Without it the panel shows nothing at all
 * while the approval dialog is open, which reads as a hang.
 */
export async function approveRuntimeEffect(
  approvals: ApprovalBroker,
  request: PolicyRequest,
  signal?: AbortSignal,
  notify?: RuntimeStudioInput['onApproval'],
  detail?: string,
  hooks?: LifecycleEventPort,
  hookChecked = false,
  runId?: string,
  callId?: string,
): Promise<boolean> {
  notify?.('waiting', request.effect, callId);
  try {
    if (!hookChecked && (await hookRefusesApproval(hooks, request, signal))) {
      notify?.('rejected', request.effect, callId);
      return false;
    }
    const approved = await askWithFullText(approvalPreviewText(request, detail), (preview) =>
      approvals.request(
        {
          kind: 'runtimeEffect',
          title: vscode.l10n.t('Approve agent effect'),
          message: vscode.l10n.t('Review the exact scope before this operation runs.'),
          ...(request.subject !== undefined &&
          isReviewableEdit(request.subject.tool, request.subject.operation)
            ? { reviewable: true }
            : {}),
          ...(request.subject?.repeatable === true
            ? { repeatKey: `${request.subject.tool}.${request.subject.operation}` }
            : {}),
          effect: {
            ...describeRuntimeEffect(request, detail),
            ...(preview === '' ? {} : { sanitizedPreview: preview }),
          },
        },
        signal,
        runId,
      ),
    );
    notify?.(approved ? 'approved' : 'rejected', request.effect, callId);
    return approved;
  } catch (error: unknown) {
    notify?.('rejected', request.effect, callId);
    throw error;
  }
}

/**
 * Asks the user's `approval-requested` hooks before the card is shown.
 *
 * A hook that passes changes nothing: the user is still asked. A refusal says so
 * on screen, because otherwise the call would just appear to deny itself.
 */
async function hookRefusesApproval(
  hooks: LifecycleEventPort | undefined,
  request: PolicyRequest,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  if (hooks === undefined) return false;
  const toolName = request.subject?.tool ?? request.effect;
  const decision = await hooks.emit(
    { event: 'approval-requested', toolName, effect: request.effect, risk: request.risk },
    signal,
  );
  if (!decision.blocked) return false;
  if (signal?.aborted !== true) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('Your approval hook refused {0}, so you were not asked.', toolName),
    );
  }
  return true;
}

export function runtimeBrowserScope(configuration: RuntimeConfiguration): BrowserScope {
  const origins = [configuration.backendUrl, configuration.frontendUrl].flatMap((value) =>
    value === undefined ? [] : [new URL(value).origin],
  );
  return {
    // A workspace value replaces the user's list in `get`, so both are named.
    allowedOrigins: browserAllowedOrigins(origins, [
      ...configuration.browserOrigins,
      ...configuration.userBrowserOrigins,
    ]),
    privateOrigins: browserAllowedOrigins(origins, configuration.userBrowserOrigins),
    allowExternalNavigationWithApproval: true,
    allowDownloads: false,
    maxDownloadBytes: 104_857_600,
  };
}

export function runtimeFlagshipHostIdentityHash(
  state: ExtensionState,
  configuration: ConfigurationService,
  workspaceScope: WorkspaceScopeService,
  targetManifestHash: string | undefined,
): string {
  const workspaceId = workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing';
  const workspaceRoot =
    workspaceId === 'workspace:missing'
      ? 'workspace:missing'
      : workspaceScope.selectedFolder().uri.toString();
  const current = configuration.read();
  return flagshipHostIdentityHash({
    accountId: state.snapshot.user?.id ?? 'account:anonymous',
    workspaceId,
    workspaceRoot,
    targetIdentity: targetManifestHash ?? 'target:unavailable',
    policyIdentity: [
      current.backendUrl,
      enforcedModeOf(configuration),
      String(vscode.workspace.isTrusted),
    ].join('|'),
  });
}

/** The tools' own second questions, answered for them while Bypass is in force. */
export function studioDirectApprovals(
  approvals: ApprovalBroker,
  configuration: ConfigurationService,
  state: ExtensionState,
  planRun: () => boolean = () => false,
): Pick<ApprovalBroker, 'request'> {
  return bypassableApprovals(approvals, () => !planRun() && bypassInForce(configuration, state));
}

/** True while Bypass answers for the person; the Plan agent and an unknown policy rule it out. */
export function bypassInForce(configuration: ConfigurationService, state: ExtensionState): boolean {
  return bypassActive(
    enforcedModeOf(configuration),
    state.snapshot.organizationPolicy,
    vscode.workspace.isTrusted,
  );
}

/**
 * What the tool policy enforces right now: the approval mode, or Plan when the Plan agent is chosen
 * now or was chosen when this run started.
 */
export function enforcedModeOf(
  configuration: ConfigurationService,
  planRun = false,
): PermissionMode {
  const { agentMode, permissionMode } = configuration.read();
  return enforcedPermissionMode(permissionMode, planRun ? 'PLAN' : agentMode);
}

/** Where the protected-file check resolves a path, and what the user added to its list. */
export function protectedPathPorts(
  files: { workspaceRootUri(rootKey: string): vscode.Uri },
  selectedRoot: () => string,
) {
  return {
    protectedPaths: userProtectedPaths,
    isOtherRoot: (rootKey: string): boolean => {
      try {
        return files.workspaceRootUri(rootKey).toString() !== selectedRoot();
      } catch {
        return true;
      }
    },
    rootFolder: (rootKey: string): string | undefined => {
      const uri = files.workspaceRootUri(rootKey);
      return uri.scheme === 'file' ? uri.fsPath : undefined;
    },
  };
}

interface RuntimeFingerprintDependencies {
  readonly state: ExtensionState;
  readonly configuration: ConfigurationService;
  readonly workspaceScope: WorkspaceScopeService;
  readonly git: GitAgentService;
}

export async function runtimeFingerprint(
  dependencies: RuntimeFingerprintDependencies,
  epochs: {
    readonly account: number;
    readonly workspace: number;
    readonly target: number;
    readonly policy: number;
  },
  signal: AbortSignal,
) {
  const workspace = dependencies.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing';
  let files = hashRuntimeValue({ workspace, unavailable: true });
  let gitHead = '';
  try {
    const receipt = await dependencies.git.execute(
      { rootKey: workspace, operation: 'status' },
      signal,
    );
    files = receipt.afterWorkingTreeHash;
    gitHead = receipt.afterHead ?? '';
  } catch {
    // Non-Git workspaces retain a stable, explicit unavailable fingerprint.
  }
  return {
    account: dependencies.state.snapshot.user?.id ?? 'account:anonymous',
    workspace,
    target: 'target:workspace',
    policy: hashRuntimeValue({ epochs, mode: enforcedModeOf(dependencies.configuration) }),
    files,
    gitHead,
  };
}

export function hashRuntimeValue(value: unknown): string {
  return `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

interface TargetRouterDependencies {
  readonly manifest: CapabilityManifest;
  readonly targets: ExecutionTargetRegistry;
  readonly router: RuntimeToolRouter;
  readonly currentManifestHash: string | undefined;
  readonly currentTargetEpoch: number;
}

export function buildRuntimeTargetRouter(dependencies: TargetRouterDependencies): {
  readonly router: TargetAwareToolRouter;
  readonly manifestHash: string;
  readonly targetEpoch: number;
} {
  const manifestHash = hashRuntimeValue(dependencies.manifest.targets);
  const targetEpoch =
    dependencies.currentManifestHash !== undefined &&
    dependencies.currentManifestHash !== manifestHash
      ? dependencies.currentTargetEpoch + 1
      : dependencies.currentTargetEpoch;
  const delegates = new Map<string, RuntimeToolRouter>();
  for (const target of dependencies.manifest.targets) {
    dependencies.targets.register(
      target,
      {
        // Execution readiness (`target.online`) proves nothing about internet reachability.
        // Without a probe the only truthful claim is that the workspace itself is reachable;
        // asserting 'internet' here would fabricate research capability the host has not proven.
        networkReachability: 'workspace-only',
        browserAvailability: target.capabilities.includes(browserToolDefinition.name)
          ? 'visible-local'
          : 'none',
      },
      targetEpoch,
    );
    delegates.set(target.id, dependencies.router);
  }
  return {
    router: new TargetAwareToolRouter(dependencies.targets, delegates),
    manifestHash,
    targetEpoch,
  };
}

export async function steerRuntime(
  transport: BackendRuntimeTransport,
  runtime: RuntimeRunService | undefined,
  runId: string | undefined,
  epochs: ToolInvocation['epochs'],
  message: string,
): Promise<void> {
  if (runtime === undefined || runId === undefined) throw new Error('No Runtime V2 run is active');
  const steeringId = `steering:${randomUUID()}`;
  const observedNext = runtime.snapshot.runs[runId]?.steeringNextSequence ?? 0;
  await sendInSteeringOrder(runtime, observedNext, (sequence) =>
    transport.steer(
      runId,
      {
        schemaVersion: '2.0',
        steeringId,
        runId,
        sequence,
        idempotencyKey: `steering-key:${randomUUID()}`,
        message,
        epochs,
        receivedAt: new Date().toISOString(),
      },
      new AbortController().signal,
    ),
  );
}

type RuntimeEpochs = ToolInvocation['epochs'];

/**
 * A change of account raises the account epoch and nothing else.
 *
 * The workspace is still the same tree, so its undo history and its run-scoped
 * stores are still about files that are still there. Clearing them here would
 * throw away recoverable work for a reason unrelated to it.
 */
export function nextAccountEpoch(epochs: RuntimeEpochs): RuntimeEpochs {
  return { ...epochs, account: epochs.account + 1 };
}

export function nextWorkspaceEpoch(epochs: RuntimeEpochs): RuntimeEpochs {
  return { ...epochs, workspace: epochs.workspace + 1 };
}

/**
 * What a change of folder makes untrue.
 *
 * An undo entry restores bytes into the workspace it was captured from.
 * Replaying one after a folder change would write a stale file into a tree that
 * never had it, which is the rare kind of undo that damages rather than
 * repairs.
 */
export function forgetWorkspaceScopedState(
  transactions: { forgetUndoHistory: () => void },
  stores: { clear: () => void },
): void {
  transactions.forgetUndoHistory();
  stores.clear();
}

type BrowserPageOrigin = (sessionId: string, pageId?: string) => string | undefined;

/** The page a browser call would act on, when the browser has said where it is. */
function browserPageOrigin(
  invocation: ToolInvocation,
  pageOrigin: BrowserPageOrigin | undefined,
): string | undefined {
  const { sessionId, pageId } = invocation.arguments;
  if (typeof sessionId !== 'string') return undefined;
  return pageOrigin?.(sessionId, typeof pageId === 'string' ? pageId : undefined);
}

/** The two ways the policy reaches a person: what the card adds, and the question itself. */
export function studioApprovalPorts(
  approvals: ApprovalBroker,
  mcp: () => Pick<McpToolRegistration, 'approvalDetail'> | undefined,
  runs: Pick<RuntimeStudioRuns, 'inputOf' | 'ownerOf'>,
  hooks?: LifecycleEventPort,
  pageOrigin?: BrowserPageOrigin,
): {
  readonly ownerRun: (runId: string) => string;
  readonly threadOfRun: (runId: string) => string | undefined;
  readonly describeApproval: (invocation: ToolInvocation) => Promise<string | undefined>;
  readonly hookRefuses: (
    request: PolicyRequest,
    signal?: AbortSignal,
    runId?: string,
    callId?: string,
  ) => Promise<boolean>;
  readonly approve: (
    request: PolicyRequest,
    signal?: AbortSignal,
    detail?: string,
    hookChecked?: true,
    runId?: string,
    callId?: string,
  ) => Promise<boolean>;
} {
  return {
    ownerRun: (runId) => runs.ownerOf(runId),
    threadOfRun: (runId) => runs.inputOf(runId)?.threadId,
    describeApproval: async (invocation) => {
      if (invocation.toolName === MCP_TOOL_NAME) {
        const server = await mcp()?.approvalDetail(invocation);
        if (server === undefined || invocation.operation !== 'call') return server;
        // The user approves what is sent, not only where it goes.
        return `${server}\n${runtimeApprovalDetail(invocation)}`;
      }
      // The policy adapter writes the process card itself.
      if (invocation.toolName === PROCESS_TOOL_NAME) return undefined;
      return runtimeApprovalDetail(invocation, browserPageOrigin(invocation, pageOrigin));
    },
    hookRefuses: async (request, signal, runId, callId) => {
      if (!(await hookRefusesApproval(hooks, request, signal))) return false;
      runs.inputOf(runId)?.onApproval?.('rejected', request.effect, callId);
      return true;
    },
    approve: (request, signal, detail, hookChecked, runId, callId) =>
      approveRuntimeEffect(
        approvals,
        request,
        signal,
        runs.inputOf(runId)?.onApproval,
        detail,
        hooks,
        hookChecked === true,
        runId === undefined ? undefined : runs.ownerOf(runId),
        callId,
      ),
  };
}

/** The written deny rules of this project and organization, applied file by file to a search. */
export function searchPathExclusion(
  project: { load(): Promise<ProjectPolicy> },
  state: ExtensionState,
): () => Promise<(path: string) => boolean> {
  return async () => searchExclusion(await project.load(), state.snapshot.organizationPolicy);
}
