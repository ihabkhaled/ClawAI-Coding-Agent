import { RUNTIME_EFFECT_APPROVAL_KIND } from '../core/approval-broker';
import { APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE } from '../core/run-approval-receipt.constants';
import { describeExternalOutputRoots } from '../core/runtime/external-output-catalog';
import { executableToolDefinitions } from '../core/runtime/runtime-executable-tools';
import { runDefinitions } from '../core/runtime/runtime-read-only';

import { projectMemoryRun } from './project-memory-context';
import { readOnlyToolPolicy } from './read-only-tool-policy';
import { folderToolGuard } from './runtime-private-guard';
import { panelKnowledgePreamble } from './runtime-studio-knowledge';
import { scopedRulesRuntime } from './scoped-rules-context';

import type { ExtensionState } from '../core/extension-state';
import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ExternalOutputGrantStore } from './agent-coordinator.types';
import type { BackendToolPorts } from './backend-tool-ports';
import type { ConfigurationService } from './configuration-service';
import type { FlagshipDeliveryService } from './flagship-delivery-service';
import type { LifecycleHookPort } from './lifecycle-hook.types';
import type { LocalObservabilityService } from './observability-service';
import type { RunJournalService } from './run-journal-service';
import type { RuntimeEventStreamService } from './runtime-event-stream-service';
import type { RuntimePolicyV2Adapter } from './runtime-policy-v2-adapter';
import type { RuntimeRunService } from './runtime-run-service';
import type { RuntimeStudioExecutionDependencies } from './runtime-studio-execution';
import type { RuntimeStudioRuns } from './runtime-studio-runs';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { RuntimeToolRouter } from './runtime-tool-router';
import type { TargetAwareToolRouter } from './target-aware-tool-router';
import type { WorkspaceScopeService } from './workspace-scope-service';

export interface VscodeRuntimeExecutionHost {
  readonly epochs: ToolInvocation['epochs'];
  readonly router: RuntimeToolRouter;
  readonly externalOutputs: ExternalOutputGrantStore;
  /** Absent in a stand-in host; the window's studio always has it. */
  readonly backendTools?: Pick<BackendToolPorts, 'outsideAnswers'>;
  readonly policy: RuntimePolicyV2Adapter;
  readonly hooks: LifecycleHookPort;
  readonly transport: BackendRuntimeTransport;
  readonly stream: RuntimeEventStreamService;
  readonly observability: LocalObservabilityService;
  readonly journals: RunJournalService;
  readonly flagship: FlagshipDeliveryService;
  readonly state: ExtensionState;
  readonly configuration: ConfigurationService;
  readonly workspaceScope: WorkspaceScopeService;
  readonly logger: Pick<OutputLogger, 'warn'>;
  routeTargets(manifest: CapabilityManifest): TargetAwareToolRouter;
  fingerprint(signal: AbortSignal): ReturnType<RuntimeStudioExecutionDependencies['fingerprint']>;
  /** `input` names which of the window's runs this is. */
  setActiveRuntime(
    runtime: RuntimeRunService | undefined,
    runId?: string,
    input?: RuntimeStudioInput,
  ): void;
  /** Absent in a stand-in host; the window's studio always has it. */
  readonly runs?: Pick<RuntimeStudioRuns, 'pinPlan'>;
  /** With a `runId`, only that run's cards are withdrawn. */
  cancelApprovals(kind: typeof RUNTIME_EFFECT_APPROVAL_KIND, runId?: string): void;
  hash(value: unknown): string;
}

export function vscodeRuntimeExecutionDependencies(
  host: VscodeRuntimeExecutionHost,
  input: RuntimeStudioInput,
  manifest: CapabilityManifest,
): RuntimeStudioExecutionDependencies {
  const memory = projectMemoryRun(input, () => host.workspaceScope.selectedFolderPath());
  const scoped = scopedRulesRuntime(input.prompt, () => host.workspaceScope.selectedFolderPath());
  const offered = executableToolDefinitions(host.router.definitions(), manifest);
  const readOnly = input.readOnly === true;
  // Each run builds its own dependencies, so this is the one run they speak for.
  let ownRunId: string | undefined;
  type Routed = ReturnType<RuntimeStudioExecutionDependencies['targetRouter']>;
  let routed: Routed | undefined;
  // Routing raises the target epoch when the tool set changed, so it has to happen
  // before the run takes its epochs, or the first run after a change is refused.
  const route = (runtimeManifest: CapabilityManifest): Routed =>
    (routed ??= scoped.executor(host.routeTargets(runtimeManifest)));
  return {
    input: memory.input,
    manifest,
    get epochs() {
      route(manifest);
      return host.epochs;
    },
    router: host.router,
    definitions: describeExternalOutputRoots(
      runDefinitions(offered, input),
      host.externalOutputs.snapshot(),
    ),
    policy: readOnly ? readOnlyToolPolicy(host.policy) : host.policy,
    hooks: host.hooks,
    ...(host.backendTools === undefined
      ? {}
      : { earlierOutsideText: host.backendTools.outsideAnswers }),
    transport: host.transport,
    stream: host.stream,
    observability: host.observability,
    journals: host.journals,
    flagship: host.flagship,
    state: host.state,
    configuration: () => host.configuration.read(),
    autoContinueMax: () => host.configuration.read().autoContinueMax ?? 10,
    knowledge: () =>
      [
        host.configuration.read().loadKnowledge === false
          ? ''
          : panelKnowledgePreamble(host.workspaceScope.selectedFolderPath(), folderToolGuard),
        scoped.preamble(),
        memory.preamble(),
      ]
        .filter((part) => part.length > 0)
        .join('\n\n'),
    targetRouter: route,
    // With one folder open there is nothing else a file call without `rootKey` can mean.
    soleRootKey: () =>
      host.workspaceScope.snapshot().folders.length === 1 ? 'workspace-1' : undefined,
    fingerprint: (signal) => host.fingerprint(signal),
    hash: (value) => host.hash(value),
    // `memory.input` may be a copy; the window and its helpers know only `input`.
    restore: (restored) => {
      Object.assign(input, restored);
      Object.assign(memory.input, restored);
    },
    setActive: (runtime, runId) => {
      if (runId !== undefined) ownRunId = runId;
      host.setActiveRuntime(runtime, runId ?? ownRunId, input);
    },
    // The window's policy knows the run by `input`, not by the copy.
    pinPlan: () => {
      host.runs?.pinPlan(input);
    },
    releaseApprovals: () => {
      // Before the run has an id it has asked for nothing, and another run's cards stay.
      if (ownRunId !== undefined) host.cancelApprovals(RUNTIME_EFFECT_APPROVAL_KIND, ownRunId);
    },
    recordApprovals: (journal) =>
      host.policy.recordApprovalsIn(
        journal,
        (failure) => {
          host.logger.warn(APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE, failure);
        },
        ownRunId,
      ),
  };
}
