import { createHash, randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { browserAllowedOrigins } from '../core/browser-origins';
import { flagshipHostIdentityHash } from '../core/flagship-delivery';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import { browserToolDefinition } from '../infrastructure/browser-tool-executor';

import { describeRuntimeEffect } from './runtime-approval-card';
import { sendInSteeringOrder } from './runtime-steering-sender';
import { TargetAwareToolRouter } from './target-aware-tool-router';

import type { ApprovalBroker } from '../core/approval-broker';
import type { BrowserScope } from '../core/browser-operation';
import type { ExtensionState } from '../core/extension-state';
import type { PolicyRequest } from '../core/policy-v2';
import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type { ConfigurationService, RuntimeConfiguration } from './configuration-service';
import type { ExecutionTargetRegistry } from './execution-target-registry';
import type { GitAgentService } from './git-agent-service';
import type { McpToolRegistration } from './mcp-registration.types';
import type { RuntimeRunService } from './runtime-run-service';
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
): Promise<boolean> {
  notify?.('waiting', request.effect);
  try {
    const approved = await approvals.request(
      {
        kind: 'runtimeEffect',
        title: vscode.l10n.t('Approve agent effect'),
        message: vscode.l10n.t('Review the exact scope before this operation runs.'),
        effect: describeRuntimeEffect(request, detail),
      },
      signal,
    );
    notify?.(approved ? 'approved' : 'rejected', request.effect);
    return approved;
  } catch (error: unknown) {
    notify?.('rejected', request.effect);
    throw error;
  }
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
      current.permissionMode,
      String(vscode.workspace.isTrusted),
    ].join('|'),
  });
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
    policy: hashRuntimeValue({ epochs, mode: dependencies.configuration.read().permissionMode }),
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

/** The two ways the policy reaches a person: what the card adds, and the question itself. */
export function studioApprovalPorts(
  approvals: ApprovalBroker,
  mcp: () => Pick<McpToolRegistration, 'approvalDetail'> | undefined,
  input: () => RuntimeStudioInput | undefined,
): {
  readonly describeApproval: (invocation: ToolInvocation) => Promise<string | undefined>;
  readonly approve: (
    request: PolicyRequest,
    signal?: AbortSignal,
    detail?: string,
  ) => Promise<boolean>;
} {
  return {
    describeApproval: async (invocation) =>
      invocation.toolName === MCP_TOOL_NAME ? mcp()?.approvalDetail(invocation) : undefined,
    approve: (request, signal, detail) =>
      approveRuntimeEffect(approvals, request, signal, input()?.onApproval, detail),
  };
}
