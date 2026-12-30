import { createRuntimeSnapshot, type RuntimeSnapshot } from './runtime/runtime-event-reducer';
import { parseRuntimeEvent } from './runtime/runtime-protocol.schemas';
import { reduceResumableRuntimeEvent, seedResumedRuntimeRun } from './runtime/runtime-resumed-run';

import type { OrganizationPolicy } from '../backend/contracts';
import type { AuthUser, ChatThread, Entitlements, Usage } from '../backend/contracts';
import type { CreditWallet } from '../backend/credit-wallet.types';
import type { AgentMode } from './agent-mode.types';
import type { AgentRunSnapshot } from './agent-run';
import type { AgentTask } from './agent-tasks';
import type { ApprovalRequest } from './approval-broker';
import type { RoutingMode } from './configuration';
import type { ConnectionEnvironment } from './configuration';
import type { ContextReceipt } from './context-collector';
import type { WorkspaceReadiness } from './context-mode';
import type { DeliveredArtifact } from './delivered-artifact';
import type { EffortMode } from './effort-mode';
import type { Finding } from './findings';
import type { GenerationQueueSnapshot } from './generation-queue';
import type { ModelCatalogEntry } from './model-catalog';
import type { ModelEffort } from './model-effort';
import type { PermissionMode } from './permission-policy.types';
import type { CapabilityManifest } from './runtime/capability-manifest';
import type { RuntimeProtocolSelection } from './runtime/runtime-negotiation';
import type { RuntimeResumeSeed } from './runtime/runtime-resumed-run.types';
import type { RuntimeRunStateShadow } from './runtime/runtime-run-state-shadow';
import type { SpeedMode } from './speed-mode';
import type { UserQuestion } from './user-question';
import type { ViewDensity } from './view-density.types';
import type { WorkspaceScopeSnapshot } from './workspace-scope.types';

export type BackendStatus = 'connected' | 'disconnected' | 'error' | 'loading';

export interface ExtensionSnapshot {
  agentRun: AgentRunSnapshot | undefined;
  agentRuns: Record<string, AgentRunSnapshot>;
  agentMode: AgentMode;
  viewDensity: ViewDensity;
  effortMode: EffortMode;
  /** Absent until the user picks one. */
  modelEffort?: ModelEffort | undefined;
  speedMode: SpeedMode;
  approvalRequest: ApprovalRequest | undefined;
  questionRequest: UserQuestion | undefined;
  findings: readonly Finding[];
  tasks: readonly AgentTask[];
  /** The request whose run set `tasks`: the only answer they are drawn in. */
  tasksRequestId?: string | undefined;
  artifacts: readonly DeliveredArtifact[];
  organizationPolicy: OrganizationPolicy | undefined;
  backendUrl: string;
  backendCustomUrl?: string | undefined;
  backendEnvironment?: ConnectionEnvironment | undefined;
  backendStatus: BackendStatus;
  busy: boolean;
  connected: boolean;
  frontendCustomUrl?: string | undefined;
  frontendEnvironment?: ConnectionEnvironment | undefined;
  frontendUrl?: string | undefined;
  generationQueue: GenerationQueueSnapshot;
  routingMode: RoutingMode;
  runtime: RuntimeSnapshot;
  selectedModel: string;
  models: ModelCatalogEntry[];
  modelWarnings: string[];
  permissionMode: PermissionMode;
  history: ChatThread[];
  user: AuthUser | undefined;
  entitlements: Entitlements | undefined;
  usage: Usage | undefined;
  /** The connector credit and free allowance, when the server reports them. */
  wallet?: CreditWallet | undefined;
  contextReceipt: ContextReceipt | undefined;
  workspaceReadiness: WorkspaceReadiness | undefined;
  workspaceScope: WorkspaceScopeSnapshot;
  lastError: string | undefined;
}

export type StateListener = (snapshot: ExtensionSnapshot) => void;

export class ExtensionState {
  private readonly listeners = new Set<StateListener>();
  private runStateShadow: RuntimeRunStateShadow | undefined;

  constructor(private snapshotValue: ExtensionSnapshot) {}

  /** Watches admitted runtime events with the run-state table. It changes nothing. */
  shadowRunState(shadow: RuntimeRunStateShadow): void {
    this.runStateShadow = shadow;
  }

  get snapshot(): ExtensionSnapshot {
    return this.snapshotValue;
  }

  update(patch: Partial<Omit<ExtensionSnapshot, 'runtime'>>): void {
    this.snapshotValue = {
      ...this.snapshotValue,
      ...patch,
    };
    this.publish();
  }

  applyRuntimeEvent(value: unknown): void {
    const event = parseRuntimeEvent(value);
    const prior = this.snapshotValue.runtime;
    const runtime = reduceResumableRuntimeEvent(prior, event);
    if (runtime === prior) {
      return;
    }
    this.runStateShadow?.observe(prior.runs[event.runId], runtime.runs[event.runId], event);
    this.snapshotValue = { ...this.snapshotValue, runtime };
    this.publish();
  }

  /** Opens the panel's ledger for a run resumed from its journal. A held run is kept. */
  resumeRuntimeRun(seed: RuntimeResumeSeed): void {
    const runtime = seedResumedRuntimeRun(this.snapshotValue.runtime, seed);
    if (runtime === this.snapshotValue.runtime) return;
    this.snapshotValue = { ...this.snapshotValue, runtime };
    this.publish();
  }

  resetRuntime(): void {
    this.snapshotValue = {
      ...this.snapshotValue,
      runtime: createRuntimeSnapshot(this.snapshotValue.runtime.capabilityManifest),
    };
    this.publish();
  }

  /**
   * Replaces the capability manifest and clears the runtime snapshot with it.
   *
   * The manifest describes what the execution target can actually do, so it
   * stops being true the moment workspace trust is granted or the folder set
   * changes. Everything already reduced from the old manifest — negotiated
   * protocol, live run, tool results — describes a target that no longer
   * exists, which is why this resets rather than merges.
   */
  setCapabilityManifest(capabilityManifest: CapabilityManifest): void {
    if (capabilityManifest === this.snapshotValue.runtime.capabilityManifest) return;
    this.snapshotValue = {
      ...this.snapshotValue,
      runtime: createRuntimeSnapshot(capabilityManifest),
    };
    this.publish();
  }

  setRuntimeProtocolSelection(protocolSelection: RuntimeProtocolSelection): void {
    this.snapshotValue = {
      ...this.snapshotValue,
      runtime: { ...this.snapshotValue.runtime, protocolSelection },
    };
    this.publish();
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshotValue);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(): void {
    for (const listener of this.listeners) {
      listener(this.snapshotValue);
    }
  }
}
