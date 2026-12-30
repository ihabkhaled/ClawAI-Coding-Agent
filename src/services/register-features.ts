import { registerAfterEditChecks } from './features/after-edit-checks-feature';
import { registerAgentsOverview } from './features/agents-overview-feature';
import { registerAnswerAttachments } from './features/answer-attachments-feature';
import { registerAnswerRich } from './features/answer-rich-feature';
import { registerBrowserEvidence } from './features/browser-evidence-feature';
import { registerChatNavigation } from './features/chat-navigation-feature';
import { registerCiWatch } from './features/ci-watch-feature';
import { registerCodeMap } from './features/code-map-feature';
import { registerCommentRequests } from './features/comment-requests-feature';
import { registerCommitMessage } from './features/commit-message-feature';
import { registerComposerBar } from './features/composer-bar-feature';
import { registerContextMeter } from './features/context-meter-feature';
import { registerConversationBranch } from './features/conversation-branch-feature';
import { registerDailyReport } from './features/daily-report-feature';
import { registerDatabaseProfiles } from './features/database-profiles-feature';
import { registerDebugMode } from './features/debug-mode-feature';
import { registerDesktopScreen } from './features/desktop-screen-feature';
import { registerDiagnosticReports } from './features/diagnostic-reports-feature';
import { registerDiagramExport } from './features/diagram-export-feature';
import { registerEditorReaders } from './features/editor-readers-feature';
import { registerFileCreation } from './features/file-creation-feature';
import { registerFixWithClawai } from './features/fix-with-clawai-feature';
import { registerFollowAgent } from './features/follow-agent-feature';
import { registerGoalMode } from './features/goal-mode-feature';
import { registerHunkReview } from './features/hunk-review-feature';
import { registerImportSettings } from './features/import-settings-feature';
import { registerInlineCompletion } from './features/inline-completion-feature';
import { registerKeepAwake } from './features/keep-awake-feature';
import { registerLifecycleEvents } from './features/lifecycle-events-feature';
import { registerMediaCreation } from './features/media-creation-feature';
import { registerMergeConflicts } from './features/merge-conflicts-feature';
import { registerModelTeam } from './features/model-team-feature';
import { registerNextPrompt } from './features/next-prompt-feature';
import { registerPanelPages } from './features/panel-pages-feature';
import { registerPasswordChange } from './features/password-change-feature';
import { registerPlanComments } from './features/plan-comments-feature';
import { registerPlatformConnections } from './features/platform-connections-feature';
import { registerPlatformWorkflows } from './features/platform-workflows-feature';
import { registerProjectMemory } from './features/project-memory-feature';
import { registerPromptImprover } from './features/prompt-improver-feature';
import { registerPullRequestReview } from './features/pull-request-review-feature';
import { registerReviewAllChanges } from './features/review-all-changes-feature';
import { registerReviewMyChanges } from './features/review-my-changes-feature';
import { registerReviewedAutoMode } from './features/reviewed-auto-mode-feature';
import { registerScopedRules } from './features/scoped-rules-feature';
import { registerShowFeatures } from './features/show-features-feature';
import { registerSlashCommands } from './features/slash-commands-feature';
import { registerSpecifications } from './features/specifications-feature';
import { registerSymbolExplainer } from './features/symbol-explainer-feature';
import { registerWorktreeSetup } from './features/worktree-setup-feature';
import { createModelHelper } from './model-helper';

import type { FeatureDisposable, FeatureHost, RegisterFeature } from './feature-host.types';

const FEATURES: readonly RegisterFeature[] = [
  registerAfterEditChecks,
  registerAgentsOverview,
  registerAnswerAttachments,
  registerAnswerRich,
  registerBrowserEvidence,
  registerChatNavigation,
  registerCiWatch,
  registerCodeMap,
  registerCommentRequests,
  registerCommitMessage,
  registerComposerBar,
  registerPanelPages,
  registerContextMeter,
  registerConversationBranch,
  registerDailyReport,
  registerDatabaseProfiles,
  registerDebugMode,
  registerDesktopScreen,
  registerDiagnosticReports,
  registerDiagramExport,
  registerEditorReaders,
  registerFileCreation,
  registerFixWithClawai,
  registerFollowAgent,
  registerGoalMode,
  registerHunkReview,
  registerImportSettings,
  registerInlineCompletion,
  registerKeepAwake,
  registerLifecycleEvents,
  registerMediaCreation,
  registerMergeConflicts,
  registerModelTeam,
  registerNextPrompt,
  registerPasswordChange,
  registerPlanComments,
  registerPlatformConnections,
  registerPlatformWorkflows,
  registerProjectMemory,
  registerPromptImprover,
  registerPullRequestReview,
  registerReviewAllChanges,
  registerReviewMyChanges,
  registerReviewedAutoMode,
  registerScopedRules,
  registerShowFeatures,
  registerSlashCommands,
  registerSpecifications,
  registerSymbolExplainer,
  registerWorktreeSetup,
];

/** Wires every self-contained feature; one that throws is logged and never stops activation. */
export function registerFeatures(input: Omit<FeatureHost, 'models'>): FeatureDisposable[] {
  const models = createModelHelper(input.backend, input.state, input.studio.oneAnswer);
  const host: FeatureHost = { ...input, models };
  host.chatView.extras.onUnhandled((id) => {
    host.logger.warn(`The panel sent a message for the extra "${id}", and no feature answers it.`);
  });
  return FEATURES.flatMap((register) => {
    try {
      return [...register(host)];
    } catch (error: unknown) {
      host.logger.error(`A feature failed to register: ${String(error)}`);
      return [];
    }
  });
}
