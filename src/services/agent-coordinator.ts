import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { type BackendClient } from '../backend/backend-client';
import { AccountEpoch } from '../core/account-epoch';
import { ApprovalBroker } from '../core/approval-broker';
import { totalAttachmentBytes } from '../core/chat-attachment';
import { type ContextMode } from '../core/context-mode';
import { GenerationThreadRegistry } from '../core/generation-thread-registry';
import { selectedModelAcceptsImages } from '../core/model-vision';
import { type OutputLogger } from '../infrastructure/output-logger';
import { type VscodeWorkspaceEditAdapter } from '../infrastructure/vscode-workspace-edit-adapter';
import { type DiffPreviewProvider } from '../views/diff-preview-provider';
import { type ChatViewProvider } from '../webview/chat-view-provider';

import { AgentConnectionService } from './agent-connection-service';
import { collectAgentContext } from './agent-context-service';
import { coordinatorAutomation } from './agent-coordinator-automation';
import { AgentCoordinatorBoundaries } from './agent-coordinator-boundaries';
import { coordinatorCommands } from './agent-coordinator-commands';
import { coordinatorInterruptions } from './agent-coordinator-interruptions';
import {
  agentConcurrencyKey,
  cancelCoordinator,
  createBackendClient,
  generationCapacity,
  prepareGeneration,
  removeSettledAgentRun,
} from './agent-coordinator-runtime';
import { AgentCoordinatorWorkflowActions } from './agent-coordinator-workflow-actions';
import {
  type ChatPromptInput,
  type CompareInput,
  type ExternalOutputGrantStore,
  type RequestAdmission,
  type RunAgentInput,
} from './agent-coordinator.types';
import { conversationRefresher, refreshAgentData } from './agent-data-service';
import { AgentExecutionPresenter } from './agent-execution-presenter';
import { AgentRunService } from './agent-run-service';
import { AgentWorkflowService } from './agent-workflow-service';
import { AttachmentRequestService } from './attachment-request-service';
import { BrowserAuthorizationService } from './browser-authorization-service';
import { ChatParticipantService } from './chat-participant-service';
import { ChatService } from './chat-service';
import { ClawaiInitializer } from './clawai-initializer';
import { compareModels } from './compare-models-command';
import { ConfigurationService } from './configuration-service';
import { continueInNewConversation, summarizeThread } from './conversation-compaction';
import { ConversationSessionService } from './conversation-session-service';
import { coordinatorSafeEdits } from './coordinator-safe-edits';
import { GenerationScheduler } from './generation-scheduler';
import { interviewPorts, planModeForInterview } from './interview-plan-mode';
import { ModelService } from './model-service';
import { showOutdatedServerNotice, showUnsupportedTurnNotice } from './outdated-server-notice';
import { panelReports } from './panel-reports';
import { confirmInFront, projectRequiredApprovals } from './project-policy-service';
import { PromptExecutionService } from './prompt-execution-service';
import { RequestAdmissionService } from './request-admission-service';
import { runQueuedAgent } from './run-queued-agent';
import { runtimeChatPort } from './runtime-chat';
import { RuntimeProtocolService } from './runtime-protocol-service';
import { RuntimeRecoveryLauncher } from './runtime-recovery-launcher';
import { SessionControlService } from './session-control-service';
import { SideQuestionThread } from './side-question-thread';
import { expandSkillPrompt } from './skill-expansion';
import { VscodeRuntimeStudio } from './vscode-runtime-studio';
import { type WorkflowKind } from './workflow-service';
import { workspaceCheckpoints } from './workspace-checkpoints';
import { workspaceCatalogs } from './workspace-skill-catalog';

import type { ExtensionState } from '../core/extension-state';
import type { SessionVault } from '../core/session-vault';
import type { WorkspaceApprovalMemory } from '../core/workspace-approval-memory';
import type { CheckpointDependencies } from './checkpoint-command.types';
import type { OutputStyleCatalog } from './output-style-catalog';
import type { SafeEditService } from './safe-edit-service';
import type { SkillCatalogService } from './skill-catalog-service';
import type { WorkspaceContextService } from './workspace-context-service';
import type { WorkspaceScopeService } from './workspace-scope-service';

export class AgentCoordinator implements vscode.Disposable {
  readonly browserAuthorization: BrowserAuthorizationService;
  readonly chatParticipant: ChatParticipantService;
  readonly sessionControls: SessionControlService;
  private backend: BackendClient;
  private readonly accountEpoch = new AccountEpoch();
  private readonly dataRefreshEpoch = new AccountEpoch();
  private readonly runEpoch = new AccountEpoch();
  private readonly approvals: ApprovalBroker;
  private readonly admissions: RequestAdmissionService;
  private readonly connection: AgentConnectionService;
  private readonly agentWorkflows: AgentWorkflowService;
  private readonly chat: ChatService;
  private readonly configuration = new ConfigurationService();
  private readonly initializer = new ClawaiInitializer();
  private readonly modelService: ModelService;
  private readonly attachmentRequests: AttachmentRequestService;
  private readonly promptExecutions: PromptExecutionService;
  readonly safeEdits: SafeEditService;
  private readonly generations: GenerationScheduler;
  private readonly conversations: ConversationSessionService;
  private readonly activeThreads = new GenerationThreadRegistry();
  private readonly runtimeRecovery: RuntimeRecoveryLauncher;
  readonly runtimeStudio: VscodeRuntimeStudio;
  private readonly boundaries: AgentCoordinatorBoundaries;
  private readonly workflowActions: AgentCoordinatorWorkflowActions;
  private view: ChatViewProvider | null = null;
  /** Slash commands the workspace and this VS Code profile define. */
  /** Slash commands and response styles the workspace and profile define. */
  private readonly skills: SkillCatalogService;

  private readonly outputStyles: OutputStyleCatalog;

  /** One archived thread for questions that must not enter the conversation. */
  private readonly sideQuestions = new SideQuestionThread(() => this.backend);

  /** Named snapshots of the files the agent has changed this session. */
  private readonly checkpoints: CheckpointDependencies;

  constructor(
    readonly state: ExtensionState,
    private readonly sessionVault: SessionVault,
    private readonly logger: OutputLogger,
    private readonly editAdapter: VscodeWorkspaceEditAdapter,
    private readonly diffPreview: DiffPreviewProvider,
    private readonly context: WorkspaceContextService,
    approvalMemory: WorkspaceApprovalMemory,
    externalOutputs: ExternalOutputGrantStore,
    extensionContext: vscode.ExtensionContext,
    private readonly workspaceScope: WorkspaceScopeService,
  ) {
    this.backend = createBackendClient(this.configuration.read(), this.sessionVault);
    const catalogs = workspaceCatalogs(extensionContext.globalStorageUri, workspaceScope);
    this.skills = catalogs.skills;
    this.outputStyles = catalogs.outputStyles;
    this.attachmentRequests = new AttachmentRequestService(
      () => this.backend,
      () => this.view,
      () => selectedModelAcceptsImages(this.state.snapshot),
    );
    this.approvals = new ApprovalBroker(this.state);
    this.runtimeStudio = new VscodeRuntimeStudio(
      extensionContext,
      this.state,
      this.configuration,
      workspaceScope,
      externalOutputs,
      this.approvals,
      () => this.backend,
      this.logger,
    );
    this.checkpoints = workspaceCheckpoints(this.runtimeStudio, extensionContext.workspaceState);
    this.runtimeRecovery = new RuntimeRecoveryLauncher(
      this.state,
      this.runtimeStudio,
      this.logger,
      () => this.view,
    );
    this.generations = new GenerationScheduler({
      after: async (signal) => {
        if (!this.state.snapshot.connected) {
          return;
        }
        await this.refreshConversations(signal);
      },
      before: () => prepareGeneration(this.state),
      capacity: () => generationCapacity(this.state),
      dropped: (requestId) => {
        this.view?.dropRequest(requestId);
      },
      failed: (error, requestId) => this.boundaries.generationFailed(error, requestId),
      queueChanged: (generationQueue) => {
        this.state.update({ busy: generationQueue.active.length > 0, generationQueue });
      },
      settled: (requestId) => {
        this.activeThreads.forget(requestId);
        removeSettledAgentRun(this.state, requestId);
        this.conversations.forgetRequest(requestId);
        this.view?.releaseRequest(requestId);
      },
    });
    this.browserAuthorization = new BrowserAuthorizationService(this.backend);
    this.conversations = new ConversationSessionService(
      this.state,
      () => this.backend,
      () => this.view,
    );
    this.boundaries = new AgentCoordinatorBoundaries(
      () => this.backend,
      () => this.view,
      this.state,
      this.logger,
      this.activeThreads,
      this.runEpoch,
      this.accountEpoch,
      this.runtimeStudio,
      this.generations,
      this.approvals,
      this.attachmentRequests,
      this.conversations,
    );
    this.chat = new ChatService(this.backend, (contextReceipt) => {
      this.state.update({ contextReceipt });
    });
    this.modelService = new ModelService(this.backend);
    this.connection = new AgentConnectionService(
      this.state,
      this.sessionVault,
      this.logger,
      this.configuration,
      this.browserAuthorization,
      this.chat,
      this.modelService,
      () => this.backend,
      (configuration) => createBackendClient(configuration, this.sessionVault),
      (configuration) => {
        this.backend = createBackendClient(configuration, this.sessionVault);
      },
      new RuntimeProtocolService(() => this.backend, showOutdatedServerNotice),
      () =>
        refreshAgentData(
          this.backend,
          this.configuration,
          this.modelService,
          this.state,
          this.accountEpoch,
          this.dataRefreshEpoch,
        ),
      () => this.view,
      () => this.boundaries.account(),
    );
    this.sessionControls = new SessionControlService(
      this.state,
      this.configuration,
      this.approvals,
      approvalMemory,
      projectRequiredApprovals(workspaceScope),
      confirmInFront,
    );
    this.admissions = new RequestAdmissionService(
      this.runEpoch,
      this.context,
      this.sessionControls,
      externalOutputs,
    );
    const runtimeChat = runtimeChatPort(this.logger, this.runtimeStudio, showUnsupportedTurnNotice);
    this.promptExecutions = new PromptExecutionService({
      activateThread: (threadId, requestId) => {
        this.activeThreads.record(requestId, threadId);
        this.conversations.recordThread(requestId, threadId);
      },
      assertAdmission: (admission) => {
        this.admissions.assert(admission);
      },
      attachments: this.attachmentRequests,
      backend: () => this.backend,
      captureAdmission: (threadId) => this.captureAdmission(threadId),
      chat: this.chat,
      collect: (...args) =>
        collectAgentContext(
          this.context,
          this.state,
          this.refreshWorkspaceReadiness.bind(this),
          ...args,
        ),
      configuration: this.configuration,
      expandSkill: (content) => expandSkillPrompt(this.skills, content),
      conversations: this.conversations,
      generations: this.generations,
      projectRules: () => this.context.projectRules(),
      runtimeChat,
      state: this.state,
      beforeSend: this.panel.beforeSend,
      view: () => this.view,
    });
    this.chatParticipant = new ChatParticipantService(
      this.state,
      this.logger,
      this.configuration,
      this.context,
      this.chat,
      this.admissions,
      this.generations,
      (threadId, requestId) => {
        this.activeThreads.record(requestId, threadId);
      },
      (requestId) => this.cancel(requestId),
      () => this.boundaries.account(),
      runtimeChat,
    );
    this.safeEdits = coordinatorSafeEdits(
      this.editAdapter,
      this.diffPreview,
      this.sessionControls,
      this.runtimeStudio,
    );
    const agentExecutions = new AgentExecutionPresenter(
      new AgentRunService(this.context, this.sessionControls, this.chat, this.safeEdits),
      this.state,
      () => this.view,
      (threadId, requestId) => {
        this.activeThreads.record(requestId, threadId);
        this.conversations.recordThread(requestId, threadId);
      },
    );
    this.agentWorkflows = new AgentWorkflowService({
      assertAdmission: (admission) => {
        this.admissions.assert(admission);
      },
      attachments: this.attachmentRequests,
      captureAdmission: (threadId) => this.captureAdmission(threadId),
      chat: this.chat,
      configuration: this.configuration,
      context: this.context,
      conversations: this.conversations,
      executions: agentExecutions,
      state: this.state,
    });
    this.workflowActions = new AgentCoordinatorWorkflowActions(
      () => this.captureAdmission(),
      () => this.openChat(),
      (input) => this.send(input),
      this.promptExecutions,
      this.agentWorkflows,
      this.generations,
    );
  }

  attachView(view: ChatViewProvider): void {
    this.view = view;
  }

  /**
   * The router every runtime tool call goes through.
   *
   * Exposed read-only for the extension-host test API, which is the only lane
   * that can drive the real executors against a real VS Code workspace. See
   * `extension-test-api.ts` for why that API exists only under the test runner.
   */
  get toolRouter(): VscodeRuntimeStudio['router'] {
    return this.runtimeStudio.router;
  }

  /** The current client; replaced on sign-in, so read it per use, never cache it. */
  readonly currentBackend = (): BackendClient => this.backend;

  async initialize(): Promise<void> {
    // Same readiness refresh and trust context key a trust change publishes.
    await this.trustChanged();
    await this.connection.initialize();
    this.runtimeRecovery.start();
  }

  async configurationChanged(): Promise<void> {
    await this.connection.configurationChanged();
    this.generations.refreshCapacity();
  }

  async trustChanged(): Promise<void> {
    this.refreshWorkspaceReadiness();
    const trusted = vscode.workspace.isTrusted;
    await vscode.commands.executeCommand('setContext', 'clawAI.workspaceTrusted', trusted);
  }

  refreshWorkspaceReadiness(): void {
    this.state.update({
      workspaceReadiness: this.context.readiness(),
      workspaceScope: this.context.scopeSnapshot(),
    });
  }

  async selectWorkspaceFolder(folderKey: string): Promise<void> {
    await this.handleWorkspaceBoundary(() => {
      this.context.selectWorkspaceFolder(folderKey);
      this.refreshWorkspaceReadiness();
    });
  }

  async workspaceFoldersChanged(): Promise<void> {
    await this.handleWorkspaceBoundary(() => {
      this.refreshWorkspaceReadiness();
    });
  }

  async connect(backendUrl: string): Promise<void> {
    await this.connection.connect(backendUrl);
    this.runtimeRecovery.start();
  }

  dispose(): void {
    this.runtimeRecovery.dispose();
    this.approvals.dispose();
    this.generations.dispose();
    this.browserAuthorization.dispose();
    this.runtimeStudio.dispose();
  }

  async logout(): Promise<void> {
    await this.boundaries.account();
    await this.connection.logout();
  }

  openChat = (threadId?: string): Promise<string | undefined> =>
    this.conversations.openChat(threadId);

  async openThread(input: { sessionId: string; threadId: string }): Promise<void> {
    if (!this.state.snapshot.connected) return;
    await this.connection.run(() => this.conversations.loadThread(input.sessionId, input.threadId));
  }

  send = (input: ChatPromptInput): Promise<void> => this.promptExecutions.send(input);

  async runAgent(input: RunAgentInput): Promise<void> {
    const requestId = input.requestId ?? randomUUID();
    await planModeForInterview(input.content, interviewPorts(this.configuration, this.view));
    // Expanded once, here, before the prompt reaches any transport. Doing it
    // deeper would mean every path that sends a prompt had to remember to,
    // and one of them would forget.
    const content = await expandSkillPrompt(this.skills, input.content);
    const queuedInput = await this.agentWorkflows.snapshot({
      ...input,
      content,
      kind: 'generate',
    });
    const sessionId = await this.agentWorkflows.prepare(queuedInput, requestId);
    await this.generations.enqueue(
      requestId,
      'agent',
      input.content,
      (signal) =>
        runQueuedAgent(
          { workflows: this.agentWorkflows, studio: this.runtimeStudio, state: this.state },
          { view: () => this.view, logger: this.logger },
          { queuedInput, typed: input.content, requestId, signal },
        ),
      {
        concurrencyKey: agentConcurrencyKey(this.state, sessionId, queuedInput.admission.threadId),
        modelLabel: queuedInput.modelLabel,
        retainedBytes: totalAttachmentBytes(input.attachments),
      },
    );
  }

  compare = (input: CompareInput): Promise<void> => this.promptExecutions.compare(input);

  compareModels = (judgeEnabled = false): Promise<void> =>
    compareModels(
      { state: this.state, captureAdmission: () => this.captureAdmission() },
      { openChat: () => this.openChat(), compare: (input) => this.compare(input) },
      judgeEnabled,
    );

  ask = (contextMode: ContextMode): Promise<void> => this.workflowActions.ask(contextMode);

  runReadOnlyWorkflow = (kind: WorkflowKind, contextMode: ContextMode): Promise<void> =>
    this.workflowActions.runReadOnly(kind, contextMode);

  runEditWorkflow = (kind: WorkflowKind, contextMode: ContextMode): Promise<void> =>
    this.workflowActions.runEdit(kind, contextMode);

  private readonly automationWiring = coordinatorAutomation({
    studio: () => this.runtimeStudio,
    runAgent: (input) => this.runAgent(input),
  });

  /** Scheduled runs and saved workflows. Starting the schedule is `startScheduler`. */
  readonly automation = this.automationWiring.automation;

  /** Begins waiting on the saved schedule; see `coordinatorAutomation`. */
  startScheduler = (): Promise<void> => this.automationWiring.startScheduler();

  readonly commands = coordinatorCommands({
    connection: () => this.connection,
    initializer: () => this.initializer,
    conversations: () => this.conversations,
    state: () => this.state,
    safeEdits: () => this.safeEdits,
    undoDepth: () => this.runtimeStudio.undoDepth,
    journals: () => this.runtimeStudio.journals,
    findings: () => this.runtimeStudio.stores.findings,
    view: () => this.view,
    configuration: () => this.configuration,
    backend: () => this.backend,
    refreshHistory: () => this.refreshConversations(),
    sessionControls: () => this.sessionControls,
    outputStyles: () => this.outputStyles,
    sideQuestions: () => this.sideQuestions,
    oneAnswer: () => this.runtimeStudio.oneAnswer,
    checkpoints: () => this.checkpoints,
    summarize: () => (threadId, instruction) =>
      summarizeThread(
        this.backend,
        this.configuration.read(),
        this.state.snapshot.models,
        threadId,
        instruction,
        { hooks: this.runtimeStudio.hooks, history: this.state.snapshot.history },
        this.runtimeStudio.oneAnswer,
      ),
    startContinuation: () => (seed) => continueInNewConversation(this, seed),
  });

  /** What the panel reports and this side resolves: tokens, compaction answers, dropped files. */
  readonly panel = panelReports({
    snapshot: () => this.state.snapshot,
    configuration: this.configuration,
    workspaceRoot: () => this.workspaceScope.selectedFolder().uri.fsPath,
    appendToComposer: async (text) => this.view?.appendToComposer(text),
    compact: () => this.commands.compactConversation(),
    compactSilently: (threadId) => this.commands.compactConversationUnattended(threadId),
    threadExists: (threadId) =>
      this.state.snapshot.history.some((entry) => entry.id === threadId) ||
      this.view?.holdsThread(threadId) === true,
    offerCompaction: async (offer) => (await this.view?.postCompactionOffer(offer)) === true,
  });

  private readonly refreshConversations = conversationRefresher(() => ({
    backend: this.backend,
    historyLimit: this.configuration.read().historyLimit,
    state: this.state,
    accountEpoch: this.accountEpoch,
    refreshEpoch: this.dataRefreshEpoch,
  }));

  async cancel(requestId?: string): Promise<void> {
    await cancelCoordinator({
      ...(requestId === undefined ? {} : { requestId, recovery: this.runtimeRecovery }),
      backend: this.backend,
      logger: this.logger,
      generations: this.generations,
      threads: this.activeThreads,
      connection: this.connection,
      approvals: this.approvals,
      runtimeStudio: this.runtimeStudio,
    });
  }

  runtimeControl = (action: 'pause' | 'resume'): Promise<void> => {
    this.runtimeStudio[action]();
    return Promise.resolve();
  };
  runtimeSteer = (message: string): Promise<void> => this.runtimeStudio.steer(message);

  removeQueued = (requestId: string): void => void this.generations.remove(requestId);

  readonly interruptions = coordinatorInterruptions(() => this.approvals);

  captureAdmission(threadId?: string): RequestAdmission {
    if (!this.state.snapshot.connected) {
      throw new Error(vscode.l10n.t('Connect to ClawAI before sending a request.'));
    }
    return this.admissions.capture(threadId);
  }

  private handleWorkspaceBoundary(transition: () => void): Promise<void> {
    return this.boundaries.workspace(transition);
  }
}
