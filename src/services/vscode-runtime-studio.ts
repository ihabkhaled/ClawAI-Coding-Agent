import * as vscode from 'vscode';

import extensionPackage from '../../package.json';
import { effortBudget } from '../core/effort-mode';
import { WorkspaceMutationGate } from '../core/workspace-mutation-gate';
import { BackendRuntimeTransport } from '../infrastructure/backend-runtime-transport';
import { userBrowserEngine } from '../infrastructure/browser-engine-setting';
import {
  BrowserToolExecutor,
  browserToolDefinition,
} from '../infrastructure/browser-tool-executor';
import {
  ContainerToolExecutor,
  containerToolDefinition,
} from '../infrastructure/container-tool-executor';
import { DeterministicEvidenceArchive } from '../infrastructure/deterministic-evidence-archive';
import {
  RuntimeIntegrationGitAdapter,
  RuntimeIntegrationQualityAdapter,
} from '../infrastructure/integration-tool-executor';
import { PlaywrightBrowserDriver } from '../infrastructure/playwright-browser-driver';
import {
  QualityToolExecutor,
  qualityToolDefinition,
} from '../infrastructure/quality-tool-executor';
import { nodeTimers, WorkspaceScheduleStore } from '../infrastructure/schedule-store';
import { createVscodeCrossWindowMailbox } from '../infrastructure/vscode-cross-window-mailbox';
import { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import { VscodeIntelligenceIndex } from '../infrastructure/vscode-intelligence-index';
import { VscodeObservabilitySink } from '../infrastructure/vscode-observability-sink';
import {
  VscodeRunJournalKeyStore,
  VscodeRunJournalStorage,
} from '../infrastructure/vscode-run-journal-adapter';
import { VscodeRuntimeBindingStore } from '../infrastructure/vscode-runtime-binding-store';
import { VscodeWorkspaceDiagnostics } from '../infrastructure/vscode-workspace-diagnostics';
import { VscodeWorkspaceSymbols } from '../infrastructure/vscode-workspace-symbols';
import { workspaceRepositoryReader } from '../infrastructure/workspace-repository-identity';

import { backendAdvisor } from './backend-advisor';
import { backendToolPorts } from './backend-tool-ports';
import { BrowserControllerService } from './browser-controller-service';
import { browserObservationUploader } from './browser-observation-uploader.factory';
import { attachClawAiConnections } from './clawai-connections-vscode';
import { ContainerEngineService } from './container-engine-service';
import { conversationEndPort } from './conversation-end-service';
import { desktopToolRegistrations } from './desktop-screen-registry';
import { EvidenceBundleService } from './evidence-bundle-service';
import { ExecutionTargetRegistry } from './execution-target-registry';
import { userRunsRepositoryHooks } from './feature-settings';
import { FileTransactionService } from './file-transaction-service';
import { GitAgentService } from './git-agent-service';
import { IntegrationCoordinatorService } from './integration-coordinator-service';
import { mcpToolRegistration } from './mcp-registration';
import { LocalObservabilityService } from './observability-service';
import { otlpSink } from './otlp-sink-factory';
import { ProcessSupervisorService } from './process-supervisor-service';
import { ProjectPolicyService } from './project-policy-service';
import { RunJournalService } from './run-journal-service';
import { RunScopedContext } from './run-scoped-context';
import { RuntimeEditReview } from './runtime-edit-review';
import { RuntimeEventStreamService } from './runtime-event-stream-service';
import { assembleFlagshipDelivery } from './runtime-flagship-delivery';
import { studioOneAnswer } from './runtime-one-answer';
import { watchedRouter, type RuntimeToolRouter } from './runtime-outside-text';
import { RuntimePolicyV2Adapter } from './runtime-policy-v2-adapter';
import { browserOriginApproval, gitCommitApproval } from './runtime-studio-approvals';
import { databaseToolRegistration } from './runtime-studio-database';
import { assembleDevelopmentServices } from './runtime-studio-development-services';
import { elevationBroker } from './runtime-studio-elevation';
import { executeRuntimeStudio } from './runtime-studio-execution';
import { gitToolRegistration } from './runtime-studio-git';
import {
  buildRuntimeTargetRouter,
  hashRuntimeValue,
  runtimeBrowserScope,
  enforcedModeOf,
  studioDirectApprovals,
  protectedPathPorts,
  searchPathExclusion,
  runtimeFingerprint,
  runtimeFlagshipHostIdentityHash,
  steerRuntime,
  studioApprovalPorts,
  forgetWorkspaceScopedState,
  nextAccountEpoch,
  nextWorkspaceEpoch,
} from './runtime-studio-helpers';
import { assemblePullRequests, reviewToolRegistration } from './runtime-studio-pull-requests';
import {
  advancedToolRegistrations,
  analysisToolRegistrations,
  workspaceToolRegistrations,
} from './runtime-studio-registrations';
import { RuntimeStudioRuns } from './runtime-studio-runs';
import { createRunScopedStores, type RunScopedStores } from './runtime-studio-stores';
import { assembleSubAgents, parentPorts } from './runtime-studio-sub-agents';
import { ScheduledTaskService } from './scheduled-task-service';
import { ServerReadinessService } from './server-readiness-service';
import { vscodeRuntimeExecutionDependencies } from './vscode-runtime-execution';
import { recoverVscodeRuntime } from './vscode-runtime-recovery';
import { WorkspaceIntelligenceService } from './workspace-intelligence-service';
import { workspaceLifecycleHooks } from './workspace-lifecycle-hooks';

import type { BackendClient } from '../backend/backend-client';
import type { RUNTIME_EFFECT_APPROVAL_KIND } from '../core/approval-broker';
import type { ApprovalBroker } from '../core/approval-broker';
import type { ExtensionState } from '../core/extension-state';
import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { AdvisorPort } from '../infrastructure/advisor-tool-executor.types';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ExternalOutputGrantStore } from './agent-coordinator.types';
import type { BackendToolPorts } from './backend-tool-ports';
import type { ConfigurationService } from './configuration-service';
import type { RuntimeRunService } from './runtime-run-service';
import type { RuntimeStudioPullRequests } from './runtime-studio-pull-requests.types';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { TargetAwareToolRouter } from './target-aware-tool-router';
import type { WorkspaceScopeService } from './workspace-scope-service';

export class VscodeRuntimeStudio implements vscode.Disposable {
  readonly files: VscodeFileTransactionAdapter;
  readonly transactions: FileTransactionService;
  /** The diff and keep-or-reject list behind a file approval; the coordinator attaches them. */
  readonly editReview = new RuntimeEditReview(() => this.files);
  readonly processes = new ProcessSupervisorService();
  readonly transport: BackendRuntimeTransport;
  private readonly bindingStore: VscodeRuntimeBindingStore;
  /** This window's end of the per-user cross-window mailbox; disposed with the studio. */
  private readonly windowMail: ReturnType<typeof createVscodeCrossWindowMailbox>;

  /**
   * Hooks come from VS Code settings, never from `.clawai`: a hook runs a
   * command, and project configuration here may only ever tighten.
   */
  readonly hooks: ReturnType<typeof workspaceLifecycleHooks>;

  readonly backendTools: BackendToolPorts;
  private readonly advisor: AdvisorPort;
  readonly stream: RuntimeEventStreamService;
  /** One answer with no tools, for the advisor, summaries and panel questions. */
  readonly oneAnswer = studioOneAnswer(this);
  readonly router: RuntimeToolRouter;
  private readonly targets: ExecutionTargetRegistry;
  readonly policy: RuntimePolicyV2Adapter;
  private readonly intelligenceIndex: VscodeIntelligenceIndex;
  readonly observability: LocalObservabilityService;
  readonly flagship: ReturnType<typeof assembleFlagshipDelivery>;
  readonly git: GitAgentService;
  /** The sub-agent lane; a feature runs its own read-only graph through it. */
  readonly subAgents: ReturnType<typeof assembleSubAgents>['coordinator'];
  /** Opens pull requests and watches their checks; "fix it" is bound by the coordinator. */
  readonly pullRequests: RuntimeStudioPullRequests;
  /** Timed and recurring runs; started by the coordinator, which owns starting a run. */
  readonly schedules: ScheduledTaskService;
  readonly journals: RunJournalService;
  /** Findings and tasks: run-scoped, cleared together on a workspace change. */
  readonly stores: RunScopedStores;
  readonly browserArtifactRoot: string;
  private mcp: ReturnType<typeof mcpToolRegistration> | undefined;
  readonly runs = new RuntimeStudioRuns();
  readonly leases = this.runs.leases;
  private targetManifestHash: string | undefined;
  epochs: ToolInvocation['epochs'] = { account: 0, workspace: 0, target: 0, policy: 0 };

  constructor(
    private readonly context: vscode.ExtensionContext,
    readonly state: ExtensionState,
    readonly configuration: ConfigurationService,
    readonly workspaceScope: WorkspaceScopeService,
    readonly externalOutputs: ExternalOutputGrantStore,
    readonly approvals: ApprovalBroker,
    backend: () => BackendClient,
    readonly logger: OutputLogger,
  ) {
    this.files = new VscodeFileTransactionAdapter(externalOutputs);
    this.transactions = new FileTransactionService(
      this.files,
      new WorkspaceMutationGate(),
      () => this.configuration.read().autosave,
    );
    this.runs.edits = this.transactions.onDidApply;
    this.schedules = new ScheduledTaskService(
      new WorkspaceScheduleStore(context.workspaceState),
      nodeTimers,
    );
    this.bindingStore = new VscodeRuntimeBindingStore(context.workspaceState);
    this.windowMail = createVscodeCrossWindowMailbox(context.globalStorageUri);
    void this.windowMail.start();
    this.backendTools = backendToolPorts(backend);
    this.advisor = backendAdvisor(backend, this.state, this.oneAnswer);
    this.hooks = workspaceLifecycleHooks(
      workspaceScope,
      this.configuration,
      logger,
      context.globalStorageUri,
    );
    this.transport = new BackendRuntimeTransport(backend, this.bindingStore);
    this.stream = new RuntimeEventStreamService(this.transport);
    // Off unless an endpoint is configured, and the configuration is the
    // approval: telemetry that turns itself on is the thing people rightly
    // object to, so there is no default endpoint to opt out of.
    const remote = otlpSink(this.configuration.read(), logger, extensionPackage.version, context);
    this.observability = new LocalObservabilityService(new VscodeObservabilitySink(logger), remote);
    if (remote !== undefined) this.observability.setRemoteExport(true, true);
    this.targets = new ExecutionTargetRegistry({
      cancelTarget: async () => this.cancel(),
      cleanupOwnedProcesses: () => {
        this.processes.dispose();
        return Promise.resolve();
      },
    });
    this.policy = new RuntimePolicyV2Adapter(
      {
        accountId: () => this.state.snapshot.user?.id ?? 'account:anonymous',
        backendOrigin: () => this.configuration.read().backendUrl,
        workspaceId: () => this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
        workspaceRoot: () => this.workspaceScope.selectedFolder().uri.toString(),
        mode: (runId) => enforcedModeOf(this.configuration, this.runs.isPlanRun(runId)),
        workspaceTrusted: () => vscode.workspace.isTrusted,
        organizationPolicy: () => this.state.snapshot.organizationPolicy,
        repository: workspaceRepositoryReader(
          () => this.workspaceScope.selectedFolder().uri.fsPath,
        ),
        userPresent: () => vscode.window.state.focused,
        ...protectedPathPorts(this.files, () =>
          this.workspaceScope.selectedFolder().uri.toString(),
        ),
        reviewEdit: (invocation, signal, ask) => this.editReview.around(invocation, signal, ask),
        ...studioApprovalPorts(
          approvals,
          () => this.mcp,
          this.runs,
          this.hooks,
          (sessionId, pageId) => browser.pageOrigin(sessionId, pageId),
        ),
      },
      new ProjectPolicyService(this.workspaceScope),
    );
    const ask = studioDirectApprovals(approvals, this.configuration, this.state, () =>
      this.runs.isPlanRun(),
    );
    this.git = new GitAgentService(this.files, gitCommitApproval(ask), userRunsRepositoryHooks);
    this.pullRequests = assemblePullRequests({ files: this.files, git: this.git, approvals: ask });
    const containers = new ContainerEngineService(
      this.files,
      () => this.state.snapshot.user?.id ?? 'account:anonymous',
      () => this.runs.newestRunId() ?? 'runtime:inactive',
      () => this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
    );
    const browserArtifactRoot = vscode.Uri.joinPath(
      context.globalStorageUri,
      'browser-evidence',
    ).fsPath;
    this.browserArtifactRoot = browserArtifactRoot;
    const browserDriver = new PlaywrightBrowserDriver(this.files, browserArtifactRoot, {
      engine: userBrowserEngine,
    });
    const browser = new BrowserControllerService(
      browserDriver,
      () => runtimeBrowserScope(this.configuration.read()),
      browserOriginApproval(ask),
    );
    const readiness = new ServerReadinessService(
      () => runtimeBrowserScope(this.configuration.read()),
      {
        evidence: (sessionId, runId) => this.processes.readinessEvidence(sessionId, runId),
      },
    );
    this.intelligenceIndex = new VscodeIntelligenceIndex(
      this.files,
      () => this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
    );
    const intelligence = new WorkspaceIntelligenceService(
      this.intelligenceIndex,
      new VscodeWorkspaceDiagnostics(),
      new VscodeWorkspaceSymbols(this.files),
    );
    this.stores = createRunScopedStores(this.state, (runId) => this.runs.inputOf(runId)?.requestId);
    this.journals = new RunJournalService(
      new VscodeRunJournalStorage(context.globalStorageUri),
      new VscodeRunJournalKeyStore(context.secrets),
    );
    const evidence = new EvidenceBundleService(new DeterministicEvidenceArchive());
    const developmentServices = assembleDevelopmentServices({
      processes: this.processes,
      containers,
      files: this.files,
      readiness,
      workspaceState: context.workspaceState,
      accountId: () => this.state.snapshot.user?.id ?? 'account:anonymous',
      folderKey: () => this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
    });
    const subAgentLane = assembleSubAgents({
      runtime: {
        backend,
        currentEpochs: () => this.epochs,
        definitions: () => this.router.definitions(),
        executor: { execute: (invocation, signal) => this.router.execute(invocation, signal) },
        policy: this.policy,
        stream: this.stream,
        transport: this.transport,
        ...parentPorts(this.runs, this.state),
        board: this.runContext.boardPort(),
        mailbox: this.runContext.mailboxPort(),
      },
      files: this.files,
      globalStorageUri: context.globalStorageUri,
      selectedFolderKey: () =>
        this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
      epochs: () => this.epochs,
      findings: this.stores.findings,
      logger,
      hooks: this.hooks,
    });
    const { worktreeAdapter: subAgentWorktreeAdapter, coordinator: subAgents } = subAgentLane;
    this.subAgents = subAgents;
    const quality = new QualityToolExecutor(this.files, this.stores.findings);
    const integration = new IntegrationCoordinatorService(
      new RuntimeIntegrationGitAdapter(this.git, subAgentWorktreeAdapter),
      new RuntimeIntegrationQualityAdapter(quality),
    );
    this.flagship = assembleFlagshipDelivery({
      workspaceState: context.workspaceState,
      subAgents,
      epochs: () => this.epochs,
      integration,
      folderKey: () => this.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing',
      hostIdentityHash: () =>
        runtimeFlagshipHostIdentityHash(
          this.state,
          this.configuration,
          this.workspaceScope,
          this.targetManifestHash,
        ),
    });
    const elevation = elevationBroker(context.extensionUri, ask);
    this.mcp = mcpToolRegistration(
      context,
      this.workspaceScope,
      this.state,
      this.configuration,
      attachClawAiConnections(context, { backend, configuration: this.configuration }, approvals),
    );
    const registrations = [
      ...workspaceToolRegistrations({
        files: this.files,
        hiddenPaths: searchPathExclusion(new ProjectPolicyService(this.workspaceScope), this.state),
        transactions: this.transactions,
        artifacts: this.stores.artifacts,
        processes: this.processes,
        accountId: () => this.state.snapshot.user?.id ?? 'account:anonymous',
        pdfText: this.backendTools.pdfText,
        fileCreation: this.backendTools.fileCreation,
        media: this.backendTools.media,
        workspaceRoot: () => this.workspaceScope.selectedFolderPath(),
        leases: this.leases,
        reviews: this.editReview,
      }),
      gitToolRegistration(this.git, this.workspaceScope),
      this.pullRequests.registration,
      reviewToolRegistration({ git: this.git, agents: subAgents, findings: this.stores.findings }),
      { definition: containerToolDefinition, executor: new ContainerToolExecutor(containers) },
      databaseToolRegistration(context, this.files, ask),
      { definition: qualityToolDefinition, executor: quality },
      {
        definition: browserToolDefinition,
        executor: new BrowserToolExecutor(
          browser,
          readiness,
          browserObservationUploader(browserArtifactRoot, this.state, backend, logger),
        ),
      },
      this.mcp,
      ...analysisToolRegistrations({
        questions: this.approvals,
        conversationEnd: conversationEndPort({
          state: this.state,
          journals: this.journals,
          activeRunId: () => this.runs.newestRunId(),
          goal: () => this.runContext.goal(),
        }),
        goal: this.runContext.goalPort(),
        schedule: this.schedules,
        remoteJobs: this.backendTools.remoteJobs,
        git: this.git,
        mailbox: this.runContext.mailboxPort(),
        windowMail: this.windowMail,
        findings: this.stores.findings,
        currentEpochs: () => this.epochs,
        intelligence,
        transactions: this.transactions,
        tasks: this.stores.tasks,
        journals: this.journals,
        research: this.backendTools.research,
        artifacts: this.backendTools.artifacts,
        advisor: this.advisor,
        files: this.files,
        toolSearch: this.transport,
      }),
      ...advancedToolRegistrations({
        evidence,
        files: this.files,
        developmentServices,
        subAgents,
        integration,
        flagship: this.flagship,
        elevation,
        activeRunId: () => this.runs.newestRunId() ?? 'runtime:inactive',
        toolResultBytes: () =>
          effortBudget(this.configuration.read().effortMode).maxToolResultBytes,
      }),
      ...desktopToolRegistrations(),
    ];
    this.router = watchedRouter(registrations, this.runs, this.policy);
  }

  async execute(input: RuntimeStudioInput): Promise<void> {
    const manifest = this.state.snapshot.runtime.capabilityManifest;
    if (manifest === undefined) throw new Error('Runtime capability manifest is unavailable');
    // The approval callback belongs to this run, found again by its run id when
    // an approval is asked, so several runs can be active in one window.
    await this.runs.during(input, () => this.runStudio(input, manifest));
  }

  async recover(input: RuntimeStudioInput): Promise<boolean> {
    if (this.runs.count > 0) return false;
    const manifest = this.state.snapshot.runtime.capabilityManifest;
    if (manifest === undefined) return false;
    return this.runs.within(input, () =>
      recoverVscodeRuntime(this.recoveryDependencies(), input, manifest),
    );
  }

  /**
   * What recovery needs from the studio.
   *
   * Assembled in one place because every field is a different way of reaching
   * back into this object, and a run being resumed must see the same journal,
   * the same bindings and the same epochs as one being started.
   */
  private recoveryDependencies(): Parameters<typeof recoverVscodeRuntime>[0] {
    return {
      bindings: this.bindingStore,
      journals: this.journals,
      logger: this.logger,
      fingerprint: (signal) => this.fingerprint(signal),
      setEpochs: (epochs) => {
        this.epochs = epochs;
      },
      execution: (recoveryInput, recoveryManifest) =>
        vscodeRuntimeExecutionDependencies(this, recoveryInput, recoveryManifest),
    };
  }

  routeTargets(runtimeManifest: CapabilityManifest): TargetAwareToolRouter {
    const result = buildRuntimeTargetRouter({
      manifest: runtimeManifest,
      targets: this.targets,
      router: this.router,
      currentManifestHash: this.targetManifestHash,
      currentTargetEpoch: this.epochs.target,
    });
    this.targetManifestHash = result.manifestHash;
    this.epochs = { ...this.epochs, target: result.targetEpoch };
    return result.router;
  }

  private async runStudio(input: RuntimeStudioInput, manifest: CapabilityManifest): Promise<void> {
    const dependencies = vscodeRuntimeExecutionDependencies(this, input, manifest);
    await executeRuntimeStudio(
      this.configuration.read().agentMode === 'PLAN' // no open-task carry-on in Plan
        ? dependencies
        : { ...dependencies, tasks: () => this.stores.tasks.current() },
    );
  }

  fingerprint(signal: AbortSignal) {
    return runtimeFingerprint(
      {
        state: this.state,
        configuration: this.configuration,
        workspaceScope: this.workspaceScope,
        git: this.git,
      },
      this.epochs,
      signal,
    );
  }

  readonly hash = hashRuntimeValue;

  setActiveRuntime(
    runtime: RuntimeRunService | undefined,
    runId?: string,
    input?: RuntimeStudioInput,
  ): void {
    this.runs.set(runtime, runId, input);
  }

  cancelApprovals = (kind: typeof RUNTIME_EFFECT_APPROVAL_KIND, runId?: string): void => {
    this.approvals.cancelKind(kind, runId);
  };

  /** Stops every run in this window. */
  cancel = (): Promise<void> => this.runs.cancelAll();

  /** Stops one conversation's run and leaves the others running. */
  cancelRun = (runId: string): Promise<void> => this.runs.cancel(runId);

  pause = (): void => {
    this.flagship.pause();
  };

  resume = (): void => {
    this.flagship.resume();
  };

  /** Steers the named run, or the newest one when none is named. */
  async steer(message: string, runId?: string): Promise<void> {
    const id = runId ?? this.runs.newestRunId();
    await steerRuntime(this.transport, this.runs.runtimeOf(id), id, this.epochs, message);
  }

  /** The board and the goal this run accumulates, cleared together. */
  private readonly runContext = new RunScopedContext();

  invalidateAccount(): void {
    this.epochs = nextAccountEpoch(this.epochs);
    void this.cancel();
  }

  /** How many applied transactions the workspace can still take back. */
  get undoDepth(): number {
    return this.transactions.undoDepth;
  }

  invalidateWorkspace(): void {
    this.epochs = nextWorkspaceEpoch(this.epochs);
    forgetWorkspaceScopedState(this.transactions, this.stores);
    this.runContext.clear();
    void this.cancel();
  }

  dispose(): void {
    void this.cancel();
    this.schedules.dispose();
    this.pullRequests.monitor.dispose();
    this.processes.dispose();
    this.intelligenceIndex.dispose();
    void this.windowMail.dispose();
  }
}
