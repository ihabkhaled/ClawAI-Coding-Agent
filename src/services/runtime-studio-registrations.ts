import { MAIN_ADDRESS } from '../core/agent-mailbox.constants';
import {
  AdvisorToolExecutor,
  advisorToolDefinition,
} from '../infrastructure/advisor-tool-executor';
import {
  AgentMailboxToolExecutor,
  agentMailboxToolDefinition,
} from '../infrastructure/agent-mailbox-tool-executor';
import {
  ArtifactToolExecutor,
  artifactToolDefinition,
} from '../infrastructure/artifact-tool-executor';
import {
  AskUserToolExecutor,
  askUserToolDefinition,
} from '../infrastructure/ask-user-tool-executor';
import {
  DependencyAuditToolExecutor,
  dependencyAuditToolDefinition,
} from '../infrastructure/dependency-audit-tool-executor';
import { DevelopmentServiceDiscovery } from '../infrastructure/development-service-discovery';
import {
  DevelopmentServiceToolExecutor,
  developmentServiceToolDefinition,
} from '../infrastructure/development-service-tool-executor';
import {
  DiagramToolExecutor,
  diagramToolDefinition,
} from '../infrastructure/diagram-tool-executor';
import {
  ElevationToolExecutor,
  elevationToolDefinition,
} from '../infrastructure/elevation-tool-executor';
import {
  EndConversationToolExecutor,
  endConversationToolDefinition,
} from '../infrastructure/end-conversation-tool-executor';
import {
  EvidenceToolExecutor,
  evidenceToolDefinition,
} from '../infrastructure/evidence-tool-executor';
import {
  FileCreationToolExecutor,
  fileCreationToolDefinition,
} from '../infrastructure/file-creation-tool-executor';
import {
  FlagshipToolExecutor,
  flagshipToolDefinition,
} from '../infrastructure/flagship-tool-executor';
import { GoalToolExecutor, goalToolDefinition } from '../infrastructure/goal-tool-executor';
import {
  IntegrationToolExecutor,
  integrationToolDefinition,
} from '../infrastructure/integration-tool-executor';
import {
  IntelligenceToolExecutor,
  intelligenceToolDefinition,
} from '../infrastructure/intelligence-tool-executor';
import {
  MonitorToolExecutor,
  monitorToolDefinition,
} from '../infrastructure/monitor-tool-executor';
import {
  NotebookToolExecutor,
  notebookToolDefinition,
} from '../infrastructure/notebook-tool-executor';
import {
  NotifyUserToolExecutor,
  notifyUserToolDefinition,
} from '../infrastructure/notify-user-tool-executor';
import {
  PlanningToolExecutor,
  planningToolDefinition,
} from '../infrastructure/planning-tool-executor';
import {
  ProcessSupervisorToolExecutor,
  processSupervisorToolDefinition,
} from '../infrastructure/process-supervisor-tool-executor';
import {
  RemoteTriggerToolExecutor,
  remoteTriggerToolDefinition,
} from '../infrastructure/remote-trigger-tool-executor';
import {
  RunJournalToolExecutor,
  runJournalToolDefinition,
} from '../infrastructure/run-journal-tool-executor';
import {
  SarifImportToolExecutor,
  sarifImportToolDefinition,
} from '../infrastructure/sarif-import-tool-executor';
import {
  ScheduleToolExecutor,
  scheduleToolDefinition,
} from '../infrastructure/schedule-tool-executor';
import {
  StructuredCommandToolExecutor,
  structuredCommandToolDefinition,
} from '../infrastructure/structured-command-tool-executor';
import {
  SubAgentToolExecutor,
  subAgentToolDefinition,
} from '../infrastructure/sub-agent-tool-executor';
import {
  ToolSearchToolExecutor,
  toolSearchToolDefinition,
} from '../infrastructure/tool-search-tool-executor';
import { VscodeCommandSandbox } from '../infrastructure/vscode-command-sandbox';
import { VscodeDependencyAuditPort } from '../infrastructure/vscode-dependency-audit-port';
import { VscodeFileCreationWorkspace } from '../infrastructure/vscode-file-creation-workspace';
import {
  VscodeFilesystemToolExecutor,
  workspaceFilesystemToolDefinition,
} from '../infrastructure/vscode-filesystem-tool-executor';
import { VscodeMonitorPort } from '../infrastructure/vscode-monitor-port';
import { VscodeNotebookKernel } from '../infrastructure/vscode-notebook-kernel';
import { VscodeNotebookReader } from '../infrastructure/vscode-notebook-reader';
import { VscodeSarifPort } from '../infrastructure/vscode-sarif-port';
import { VscodeUserNotifier } from '../infrastructure/vscode-user-notifier';
import { VscodeWorkflowStore } from '../infrastructure/vscode-workflow-store';
import {
  WebResearchToolExecutor,
  webResearchToolDefinition,
} from '../infrastructure/web-research-tool-executor';
import {
  WorkflowStoreToolExecutor,
  workflowStoreToolDefinition,
} from '../infrastructure/workflow-store-tool-executor';
import {
  WorktreeToolExecutor,
  worktreeToolDefinition,
} from '../infrastructure/worktree-tool-executor';

import { userProtectedPaths } from './feature-settings';
import { folderToolGuard } from './runtime-private-guard';
import { knowledgeToolRegistration } from './runtime-studio-knowledge';
import { mediaToolRegistrations } from './runtime-studio-media';
import { optInToolRegistrations } from './runtime-studio-opt-in-tools';
import { currentToolLimits } from './tool-limit-settings';

import type {
  RuntimeStudioAdvancedTools,
  RuntimeStudioAnalysisTools,
  RuntimeStudioWorkspaceTools,
} from './runtime-studio.types';
import type { RuntimeToolRegistration } from './runtime-tool-router';

/**
 * The read-and-plan tools: the evidence graph and editor diagnostics, the plan
 * renderer, and the run journal. Grouped here for the same reason as the
 * advanced set — the studio is a composition root, not a catalogue, and it sits
 * on a 500-line ceiling that every new tool would otherwise push through.
 */
export function analysisToolRegistrations(
  parts: RuntimeStudioAnalysisTools,
): RuntimeToolRegistration[] {
  return [
    { definition: advisorToolDefinition, executor: new AdvisorToolExecutor(parts.advisor) },
    { definition: goalToolDefinition, executor: new GoalToolExecutor(parts.goal) },
    { definition: scheduleToolDefinition, executor: new ScheduleToolExecutor(parts.schedule) },
    {
      definition: remoteTriggerToolDefinition,
      executor: new RemoteTriggerToolExecutor(parts.remoteJobs),
    },
    { definition: worktreeToolDefinition, executor: new WorktreeToolExecutor(parts.git) },
    {
      // The main session's own address. Sub-agents are answered inside their
      // scope, so a call reaching this executor is always the main session.
      definition: agentMailboxToolDefinition,
      executor: new AgentMailboxToolExecutor(
        {
          read: () => parts.mailbox.read(),
          write: (mailbox) => {
            parts.mailbox.write(mailbox);
          },
          callerAddress: () => MAIN_ADDRESS,
        },
        parts.windowMail,
      ),
    },
    {
      definition: sarifImportToolDefinition,
      executor: new SarifImportToolExecutor(new VscodeSarifPort(parts.files, parts.findings)),
    },
    {
      definition: dependencyAuditToolDefinition,
      executor: new DependencyAuditToolExecutor(
        new VscodeDependencyAuditPort(parts.files, parts.findings),
      ),
    },
    {
      definition: workflowStoreToolDefinition,
      executor: new WorkflowStoreToolExecutor(
        new VscodeWorkflowStore(parts.files),
        parts.currentEpochs,
      ),
    },
    {
      definition: monitorToolDefinition,
      executor: new MonitorToolExecutor(new VscodeMonitorPort(parts.files)),
    },
    { definition: askUserToolDefinition, executor: new AskUserToolExecutor(parts.questions) },
    {
      definition: endConversationToolDefinition,
      executor: new EndConversationToolExecutor(parts.conversationEnd),
    },
    {
      definition: intelligenceToolDefinition,
      executor: new IntelligenceToolExecutor(parts.intelligence),
    },
    {
      definition: notifyUserToolDefinition,
      executor: new NotifyUserToolExecutor(new VscodeUserNotifier()),
    },
    {
      definition: planningToolDefinition,
      executor: new PlanningToolExecutor(parts.transactions, parts.tasks),
    },
    {
      definition: diagramToolDefinition,
      executor: new DiagramToolExecutor(parts.transactions),
    },
    {
      definition: runJournalToolDefinition,
      executor: new RunJournalToolExecutor(parts.journals),
    },
    {
      definition: notebookToolDefinition,
      executor: new NotebookToolExecutor(
        parts.transactions,
        new VscodeNotebookReader((key) => parts.files.workspaceRootUri(key)),
        new VscodeNotebookKernel((key) => parts.files.workspaceRootUri(key)),
      ),
    },
    {
      definition: artifactToolDefinition,
      executor: new ArtifactToolExecutor(
        new VscodeNotebookReader((key) => parts.files.workspaceRootUri(key)),
        parts.artifacts,
      ),
    },
    {
      definition: toolSearchToolDefinition,
      executor: new ToolSearchToolExecutor(parts.toolSearch),
    },
    {
      definition: webResearchToolDefinition,
      executor: new WebResearchToolExecutor(parts.research),
    },
  ];
}

/**
 * The evidence, service, sub-agent, integration, flagship and elevation tools.
 * They are grouped here so the studio stays a composition root rather than a
 * catalogue.
 */
export function advancedToolRegistrations(
  parts: RuntimeStudioAdvancedTools,
): RuntimeToolRegistration[] {
  return [
    {
      definition: evidenceToolDefinition,
      executor: new EvidenceToolExecutor(parts.evidence, parts.files),
    },
    {
      definition: developmentServiceToolDefinition,
      executor: new DevelopmentServiceToolExecutor(
        new DevelopmentServiceDiscovery(parts.files),
        parts.developmentServices,
      ),
    },
    {
      definition: subAgentToolDefinition,
      executor: new SubAgentToolExecutor(parts.subAgents, parts.toolResultBytes),
    },
    {
      definition: integrationToolDefinition,
      executor: new IntegrationToolExecutor(parts.integration),
    },
    { definition: flagshipToolDefinition, executor: new FlagshipToolExecutor(parts.flagship) },
    {
      definition: elevationToolDefinition,
      executor: new ElevationToolExecutor(parts.elevation, parts.files, parts.activeRunId),
    },
  ];
}

/**
 * The three tools every run reaches for first: the filesystem, a bounded
 * command, and the process supervisor. Grouped out of the studio for the same
 * reason as the other two sets — it is a composition root on a 500-line
 * ceiling, and these three carry the most constructor arguments of any of them.
 */
export function workspaceToolRegistrations(
  parts: RuntimeStudioWorkspaceTools,
): RuntimeToolRegistration[] {
  return [
    {
      definition: workspaceFilesystemToolDefinition,
      executor: new VscodeFilesystemToolExecutor(
        parts.files,
        parts.transactions,
        parts.artifacts,
        parts.pdfText,
        currentToolLimits,
        parts.leases,
        parts.reviews,
        parts.hiddenPaths,
      ),
    },
    {
      definition: structuredCommandToolDefinition,
      executor: new StructuredCommandToolExecutor(
        parts.files,
        { supervisor: parts.processes, ownerId: parts.accountId },
        new VscodeCommandSandbox(),
      ),
    },
    {
      definition: processSupervisorToolDefinition,
      executor: new ProcessSupervisorToolExecutor(parts.processes, parts.accountId, parts.files),
    },
    knowledgeToolRegistration(parts.workspaceRoot, folderToolGuard),
    // Off until the user's own settings switch them on; see the module.
    ...optInToolRegistrations(parts.files),
    ...mediaToolRegistrations(parts),
    ...(parts.fileCreation === undefined
      ? []
      : [
          {
            definition: fileCreationToolDefinition,
            executor: new FileCreationToolExecutor({
              server: parts.fileCreation,
              workspace: new VscodeFileCreationWorkspace(
                parts.files,
                parts.transactions,
                parts.artifacts,
                userProtectedPaths,
              ),
            }),
          },
        ]),
  ];
}
