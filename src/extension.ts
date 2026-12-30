import './core/executable-lookup-guard';

import * as vscode from 'vscode';

import extensionPackage from '../package.json';

import { localizeRedirectMessage } from './core/client-version';
import { ExtensionState } from './core/extension-state';
import { ExternalOutputGrantStore } from './core/external-output-grants';
import { sanitizeRememberedColumn } from './core/panel-placement';
import { createRuntimeSnapshot } from './core/runtime/runtime-event-reducer';
import { SessionVault } from './core/session-vault';
import { webText } from './core/web-text';
import { WorkspaceApprovalMemory } from './core/workspace-approval-memory';
import { testApiFor } from './extension-test-api';
import { createOutputLogger, logActivation } from './infrastructure/claw-logger';
import { setGitWorkspaceTrustProbe } from './infrastructure/hardened-git';
import {
  logPermissionModeChanges,
  logRunStateDisagreements,
} from './infrastructure/runtime-run-state-log';
import { VscodeContextRangeReader } from './infrastructure/vscode-context-range-reader';
import { VscodeMentionIndex } from './infrastructure/vscode-mention-index';
import { probeRuntimeHost } from './infrastructure/vscode-runtime-host-probe';
import { buildRuntimeCapabilityManifest } from './infrastructure/vscode-runtime-target-adapter';
import { VscodeTerminalTracker } from './infrastructure/vscode-terminal-capture';
import { VscodeUserNotifier } from './infrastructure/vscode-user-notifier';
import { VscodeWorkspaceEditAdapter } from './infrastructure/vscode-workspace-edit-adapter';
import { AgentCoordinator } from './services/agent-coordinator';
import { registerComposerReferenceCommands } from './services/composer-reference-commands';
import { ConfigurationService, usePermissionChoiceStore } from './services/configuration-service';
import { migrateConnectionDefault } from './services/connection-default-migration';
import { ContextFreshnessTracker } from './services/context-freshness-tracker';
import { ClawaiUriHandler } from './services/deep-link-handler';
import { reportDictationUnavailable } from './services/dictation-fallback-command';
import { ExternalOutputGrantService } from './services/external-output-grant-service';
import { useEditorGitProgramBaselines } from './services/git-hook-approval';
import { GlobalContextService } from './services/global-context-service';
import { MentionSuggestionService } from './services/mention-suggestion-service';
import { HANDOFF_KEY, claimPendingWindowHandoff } from './services/open-in-new-window-command';
import { registerAccountPresence } from './services/register-account-presence';
import { registerChatParticipant } from './services/register-chat-participant';
import { registerChatViewPlacementCommands } from './services/register-chat-view-placement-commands';
import { registerCodeActions } from './services/register-code-actions';
import { registerCodeLens } from './services/register-code-lens';
import { registerConnectedCommands } from './services/register-connected-commands';
import { registerCoreCommands } from './services/register-core-commands';
import { registerFeatures } from './services/register-features';
import { registerReopenClosedChatCommand } from './services/register-reopen-closed-chat-command';
import { registerWorkspaceCommands } from './services/register-workspace-commands';
import { registerRemoteChannelCommands } from './services/remote-channel-commands';
import { registerRemoteSessionCommands } from './services/remote-session-commands';
import { bypassInForce } from './services/runtime-studio-helpers';
import { ThreadGroupStore } from './services/thread-group-store';
import { WorkspaceContextService } from './services/workspace-context-service';
import { WorkspaceScopeService } from './services/workspace-scope-service';
import { workspaceSkillCatalog } from './services/workspace-skill-catalog';
import { ZeroRetentionController } from './services/zero-retention-controller';
import { AttentionView } from './views/attention-view';
import { DiffPreviewProvider } from './views/diff-preview-provider';
import { NotificationController } from './views/notification-controller';
import { watchSetupCompletion } from './views/setup-context-key';
import { StateTreeProvider } from './views/state-tree-provider';
import { StatusBarController } from './views/status-bar-controller';
import { ChatViewProvider } from './webview/chat-view-provider';

import type { CapabilityManifest } from './core/runtime/capability-manifest';
import type { WindowHandoff } from './core/window-handoff.types';
import type { ClawTestApi } from './extension-test-api.types';
import type { NewWindowDependencies } from './services/open-in-new-window.types';

const CHAT_COLUMN_KEY = 'clawAI.chatEditorColumn';

export function activate(context: vscode.ExtensionContext): ClawTestApi | undefined {
  setGitWorkspaceTrustProbe(() => vscode.workspace.isTrusted);
  usePermissionChoiceStore(context.workspaceState);
  webText.use(context.workspaceState);
  localizeRedirectMessage(
    vscode.l10n.t(
      'The ClawAI server address redirects to another address, which is not followed. Set the address it redirects to (for example the https one).',
    ),
  );
  const connectionConfiguration = new ConfigurationService();
  const configuration = connectionConfiguration.read();
  const workspaceScope = new WorkspaceScopeService();
  const buildManifest = (): CapabilityManifest =>
    buildRuntimeCapabilityManifest(probeRuntimeHost(context, extensionPackage.version), {
      generatedAt: new Date().toISOString(),
      manifestId: `manifest:${Date.now().toString(36)}`,
    });
  const runtimeManifest = buildManifest();
  const state = new ExtensionState({
    agentRun: undefined,
    agentRuns: {},
    agentMode: configuration.agentMode,
    viewDensity: configuration.viewDensity,
    approvalRequest: undefined,
    questionRequest: undefined,
    findings: [],
    tasks: [],
    artifacts: [],
    organizationPolicy: undefined,
    backendCustomUrl: configuration.backendCustomUrl,
    backendEnvironment: configuration.backendEnvironment,
    backendUrl: configuration.backendUrl,
    backendStatus: 'loading',
    busy: false,
    connected: false,
    frontendCustomUrl: configuration.frontendCustomUrl,
    frontendEnvironment: configuration.frontendEnvironment,
    frontendUrl: configuration.frontendUrl,
    contextReceipt: undefined,
    generationQueue: {
      active: [],
      capacity: 2,
      pending: [],
    },
    workspaceReadiness: undefined,
    entitlements: undefined,
    history: [],
    lastError: undefined,
    modelWarnings: [],
    models: [],
    effortMode: configuration.effortMode,
    modelEffort: configuration.modelEffort,
    speedMode: configuration.speedMode,
    permissionMode: configuration.permissionMode,
    routingMode: configuration.routingMode,
    runtime: createRuntimeSnapshot(runtimeManifest),
    selectedModel: configuration.selectedModel,
    usage: undefined,
    user: undefined,
    workspaceScope: workspaceScope.snapshot(),
  });
  useEditorGitProgramBaselines(context.workspaceState, () =>
    bypassInForce(connectionConfiguration, state),
  );
  const logger = createOutputLogger('ClawAI');
  logRunStateDisagreements(state, logger);
  logPermissionModeChanges(state, logger);
  const externalOutputStore = new ExternalOutputGrantStore(context.workspaceState);
  const externalOutputGrants = new ExternalOutputGrantService(externalOutputStore);
  const editAdapter = new VscodeWorkspaceEditAdapter(workspaceScope, externalOutputStore);
  const diffPreview = new DiffPreviewProvider();
  const sessionVault = new SessionVault(context.secrets);
  // Default moved to CLOUD: pin installs that used LOCAL before the first connect.
  const stopping = new AbortController();
  context.subscriptions.push({
    dispose: () => {
      stopping.abort();
    },
  });
  const connectionDefault = migrateConnectionDefault(
    context.globalState,
    connectionConfiguration,
    sessionVault,
    stopping.signal,
  );
  const approvalMemory = new WorkspaceApprovalMemory(
    context.globalState,
    () => workspaceScope.snapshot().selectedFolderKey,
  );
  const globalContext = new GlobalContextService(context.globalStorageUri);
  const workspaceContext = new WorkspaceContextService(globalContext, workspaceScope);
  const coordinator = new AgentCoordinator(
    state,
    sessionVault,
    logger,
    editAdapter,
    diffPreview,
    workspaceContext,
    approvalMemory,
    externalOutputStore,
    context,
    workspaceScope,
  );
  // Only a trusted workspace may start runs by itself.
  if (vscode.workspace.isTrusted) {
    void coordinator.startScheduler().catch((error: unknown) => {
      logger.error(`Scheduler failed to start: ${String(error)}`);
    });
  }
  const mentions = new MentionSuggestionService(
    new VscodeMentionIndex(),
    workspaceSkillCatalog(context.globalStorageUri, workspaceScope),
  );
  const chatView = new ChatViewProvider(
    context.extensionUri,
    state,
    {
      agent: (input) => coordinator.runAgent(input),
      cancel: (requestId) => coordinator.cancel(requestId),
      ...coordinator.panel,
      dictationUnavailable: (code) => reportDictationUnavailable(code),
      captureAdmission: (threadId) => coordinator.captureAdmission(threadId),
      compare: (input) => coordinator.compare(input),
      configureConnections: async (profile) => {
        await connectionConfiguration.saveConnectionProfile(profile);
        await coordinator.configurationChanged();
      },
      connect: async (profile) => {
        const updated = await connectionConfiguration.saveConnectionProfile(profile);
        await coordinator.configurationChanged();
        await coordinator.connect(updated.backendUrl);
      },
      configureLanguage: async () => {
        await vscode.commands.executeCommand('workbench.action.configureLocale');
      },
      logout: () => coordinator.logout(),
      mentionSuggestions: (text, caretIndex) => mentions.suggest(text, caretIndex),
      manageExternalOutputFolders: () => externalOutputGrants.manage(),
      openThread: (input) => coordinator.openThread(input),
      openFolder: async () => {
        await vscode.commands.executeCommand('workbench.action.files.openFolder');
      },
      refreshModels: () => coordinator.commands.refreshModels(),
      reviewChanges: async (previewId) => {
        const available = await diffPreview.show(previewId);
        if (!available) {
          await chatView.postNotice(vscode.l10n.t('No ClawAI file changes are ready to review.'));
        }
      },
      removeQueued: (requestId) => {
        coordinator.removeQueued(requestId);
        return Promise.resolve();
      },
      resolveApproval: (requestId, approved, forRun) => {
        coordinator.interruptions.resolveApproval(requestId, approved, forRun);
        return Promise.resolve();
      },
      answerQuestion: (requestId, selection) => {
        coordinator.interruptions.answerQuestion(requestId, selection);
      },
      runtimePause: () => coordinator.runtimeControl('pause'),
      runtimeResume: () => coordinator.runtimeControl('resume'),
      runtimeSteer: (message) => coordinator.runtimeSteer(message),
      runtimeStop: () => coordinator.cancel(),
      undo: () => coordinator.commands.undoLastEdit(),
      selectAgentMode: (mode) => coordinator.sessionControls.selectAgentMode(mode),
      selectViewDensity: (density) => coordinator.sessionControls.selectViewDensity(density),
      selectEffortMode: (mode) => coordinator.sessionControls.selectEffortMode(mode),
      selectModelEffort: (level) => coordinator.sessionControls.selectModelEffort(level),
      selectSpeedMode: (mode) => coordinator.sessionControls.selectSpeedMode(mode),
      selectModel: (modelKey) => coordinator.commands.selectModel(modelKey),
      selectPermissionMode: (mode, confirmed) =>
        coordinator.sessionControls.selectPermissionMode(mode, confirmed),
      selectWorkspaceFolder: (folderKey) => coordinator.selectWorkspaceFolder(folderKey),
      send: (input) => coordinator.send(input),
    },
    {
      get: () => sanitizeRememberedColumn(context.globalState.get<number>(CHAT_COLUMN_KEY)),
      remember: (column) => {
        void context.globalState.update(CHAT_COLUMN_KEY, column);
      },
    },
  );
  coordinator.attachView(chatView);

  const setupTree = new StateTreeProvider('setup', state);
  const modelTree = new StateTreeProvider('model', state);
  // Declared before the tree so the tree can read it, and given the tree's
  // refresh afterwards, because each needs the other and only one can be first.
  let refreshContextTree = (): void => undefined;
  const contextFreshness = new ContextFreshnessTracker(
    state,
    new VscodeContextRangeReader(workspaceScope),
    () => {
      refreshContextTree();
    },
  );
  const contextTree = new StateTreeProvider('context', state, undefined, (key) =>
    contextFreshness.freshness(key),
  );
  refreshContextTree = () => {
    contextTree.refresh();
  };
  const threadGroups = new ThreadGroupStore(context.workspaceState);
  const terminals = new VscodeTerminalTracker();
  const historyTree = new StateTreeProvider('history', state, () => threadGroups.read());
  const findingsTree = new StateTreeProvider('findings', state);
  const tasksTree = new StateTreeProvider('tasks', state);
  const artifactsTree = new StateTreeProvider('artifacts', state);
  const attentionTree = new StateTreeProvider('attention', state);
  const statusBar = new StatusBarController(state);
  const setupVisibility = watchSetupCompletion(state);
  const newWindowParts: NewWindowDependencies = {
    activeThreadId: () => chatView.activeThreadId(),
    workspaceFolder: () => vscode.workspace.workspaceFolders?.[0]?.uri,
    readHandoff: () => context.globalState.get<WindowHandoff>(HANDOFF_KEY),
    storeHandoff: async (handoff) => {
      await context.globalState.update(HANDOFF_KEY, handoff);
    },
    openFolderInNewWindow: async (folder) => {
      await vscode.commands.executeCommand('vscode.openFolder', folder, {
        forceNewWindow: true,
      });
    },
    openThread: (threadId) => coordinator.openChat(threadId).then(() => undefined),
    now: Date.now,
  };
  void claimPendingWindowHandoff(newWindowParts);
  const notifications = new NotificationController(state, new VscodeUserNotifier());

  context.subscriptions.push(
    notifications,
    coordinator,
    logger,
    diffPreview,
    chatView,
    setupVisibility,
    setupTree,
    modelTree,
    contextTree,
    historyTree,
    statusBar,
    new ZeroRetentionController(state),
    vscode.window.registerWebviewPanelSerializer('clawAI.chatEditor', {
      deserializeWebviewPanel: (panel, saved: unknown) => chatView.restorePanel(panel, saved),
    }),
    vscode.window.registerWebviewViewProvider('clawAI.chat', chatView, {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
    }),
    // Navigation only. See docs/adr/0001-uri-handler-navigation-only.md.
    vscode.window.registerUriHandler(
      new ClawaiUriHandler({ openChat: (threadId) => coordinator.openChat(threadId) }),
    ),
    vscode.window.registerTreeDataProvider('clawAI.setup', setupTree),
    vscode.window.registerTreeDataProvider('clawAI.model', modelTree),
    vscode.window.registerTreeDataProvider('clawAI.context', contextTree),
    vscode.workspace.onDidSaveTextDocument((document) => {
      // A save is the only moment the answer can change, and the moment a
      // person is looking, so the mark appears while they still remember the
      // edit that caused it.
      void contextFreshness.fileSaved(vscode.workspace.asRelativePath(document.uri, false));
    }),
    vscode.window.registerTreeDataProvider('clawAI.history', historyTree),
    vscode.window.registerTreeDataProvider('clawAI.tasks', tasksTree),
    tasksTree,
    vscode.window.registerTreeDataProvider('clawAI.findings', findingsTree),
    artifactsTree,
    vscode.window.registerTreeDataProvider('clawAI.artifacts', artifactsTree),
    attentionTree,
    new AttentionView('clawAI.attention', attentionTree, state),
    findingsTree,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('clawAI')) return;
      void coordinator.configurationChanged();
      void coordinator.sessionControls.settingsPermissionChanged(
        event.affectsConfiguration('clawAI.permissionMode'),
      );
      // Opt-in tools are advertised only while their setting is on.
      if (event.affectsConfiguration('clawAI.tools')) state.setCapabilityManifest(buildManifest());
    }),
    // Trust and the folder set are the two facts the capability manifest is
    // built from, so both have to rebuild it. Without this the manifest keeps
    // the values it had at activation: a window that activated untrusted goes
    // on advertising a target with no local capabilities even after the user
    // grants trust, and every tool call fails with a capability error that
    // names no cause.
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      state.setCapabilityManifest(buildManifest());
      void coordinator.trustChanged();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      state.setCapabilityManifest(buildManifest());
      void coordinator.workspaceFoldersChanged();
    }),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      workspaceContext.noteEditor(editor);
      coordinator.refreshWorkspaceReadiness();
    }),
    vscode.window.onDidChangeTextEditorSelection(() => {
      coordinator.refreshWorkspaceReadiness();
    }),
  );
  workspaceContext.noteEditor(vscode.window.activeTextEditor);
  // Bypass already named in settings.json is asked about now, not at the next settings change.
  void coordinator.sessionControls.settingsPermissionChanged(false);
  context.subscriptions.push(
    registerAccountPresence({ context, state, coordinator, logger }),
    terminals,
    ...registerComposerReferenceCommands(() => state.snapshot, chatView, terminals),
    ...registerRemoteSessionCommands(
      () => coordinator.currentBackend(),
      state,
      chatView,
      coordinator.runtimeStudio.oneAnswer,
    ),
    ...registerRemoteChannelCommands(() => coordinator.currentBackend(), state, chatView, context),
    ...registerWorkspaceCommands({
      state,
      threadGroups,
      historyTree,
      newWindowParts,
      connectionConfiguration,
      workspaceState: context.workspaceState,
      coordinator,
    }),
    ...registerChatViewPlacementCommands(),
    registerReopenClosedChatCommand(chatView),
  );
  registerCoreCommands(context, coordinator, logger, globalContext);
  context.subscriptions.push(
    registerCodeActions(),
    registerCodeLens({
      isCodeLensEnabled: () => connectionConfiguration.read().codeLensEnabled,
    }),
  );
  registerConnectedCommands({
    context,
    state,
    backend: () => coordinator.currentBackend(),
    logger,
    workspaceScope,
    version: extensionPackage.version,
  });
  context.subscriptions.push(
    ...registerFeatures({
      context,
      state,
      logger,
      configuration: connectionConfiguration,
      workspaceScope,
      coordinator,
      chatView,
      backend: coordinator.currentBackend,
      safeEdits: coordinator.safeEdits,
      studio: coordinator.runtimeStudio,
    }),
  );
  registerChatParticipant(context, coordinator);
  void logActivation(
    logger,
    connectionDefault.then(async (decision) => {
      if (decision.writeBackendLocal || decision.writeFrontendLocal) {
        await coordinator.configurationChanged();
      }
      await coordinator.initialize();
    }),
  );
  // Undefined everywhere except under the test runner. See extension-test-api.
  return testApiFor(
    context.extensionMode,
    () => coordinator.toolRouter,
    () => connectionConfiguration.read(),
  );
}

export function deactivate(): void {
  // All resources are owned by ExtensionContext subscriptions.
}
