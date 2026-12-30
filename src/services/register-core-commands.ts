import * as vscode from 'vscode';

import { contextModeForCommand } from '../core/command-context';

import type { OutputLogger } from '../infrastructure/claw-logger';
import type { AgentCoordinator } from './agent-coordinator';
import type { GlobalContextService } from './global-context-service';

/**
 * The extension's original flat command table, extracted out of
 * `extension.ts` so later waves have room to add their own `register-*`
 * files without pushing the composition root over the 500-line ceiling.
 * Behavior is unchanged; only the location moved.
 */
export function registerCoreCommands(
  context: vscode.ExtensionContext,
  coordinator: AgentCoordinator,
  logger: OutputLogger,
  globalContext: GlobalContextService,
): void {
  const commands: [string, (...arguments_: unknown[]) => unknown][] = [
    ['clawAI.connect', () => coordinator.openChat()],
    ['clawAI.logout', () => coordinator.logout()],
    [
      'clawAI.openChat',
      (threadId?: unknown) =>
        coordinator.openChat(typeof threadId === 'string' ? threadId : undefined),
    ],
    ['clawAI.askSelection', () => coordinator.ask(contextModeForCommand('clawAI.askSelection'))],
    ['clawAI.askFile', () => coordinator.ask(contextModeForCommand('clawAI.askFile'))],
    ['clawAI.askWorkspace', () => coordinator.ask(contextModeForCommand('clawAI.askWorkspace'))],
    ['clawAI.compareModels', () => coordinator.compareModels(false)],
    ['clawAI.judgeResponses', () => coordinator.compareModels(true)],
    [
      'clawAI.generateCode',
      () => coordinator.runEditWorkflow('generate', contextModeForCommand('clawAI.generateCode')),
    ],
    [
      'clawAI.fixCode',
      () => coordinator.runEditWorkflow('fix', contextModeForCommand('clawAI.fixCode')),
    ],
    [
      'clawAI.reviewCode',
      () => coordinator.runReadOnlyWorkflow('review', contextModeForCommand('clawAI.reviewCode')),
    ],
    [
      'clawAI.generateTests',
      () => coordinator.runEditWorkflow('tests', contextModeForCommand('clawAI.generateTests')),
    ],
    [
      'clawAI.generatePlan',
      () => coordinator.runReadOnlyWorkflow('plan', contextModeForCommand('clawAI.generatePlan')),
    ],
    [
      'clawAI.generateDocs',
      () => coordinator.runEditWorkflow('docs', contextModeForCommand('clawAI.generateDocs')),
    ],
    [
      'clawAI.auditWorkspace',
      () =>
        coordinator.runReadOnlyWorkflow('audit', contextModeForCommand('clawAI.auditWorkspace')),
    ],
    ['clawAI.initializeWorkspace', () => coordinator.commands.initializeWorkspace()],
    ['clawAI.openGlobalRules', () => globalContext.open('rules')],
    ['clawAI.openGlobalSkills', () => globalContext.open('skills')],
    ['clawAI.refreshModels', () => coordinator.commands.refreshModels()],
    [
      'clawAI.selectModel',
      (modelKey?: unknown) =>
        coordinator.commands.selectModel(typeof modelKey === 'string' ? modelKey : undefined),
    ],
    ['clawAI.cancel', () => coordinator.cancel()],
    ['clawAI.undoLastEdit', () => coordinator.commands.undoLastEdit()],
    ['clawAI.exportTranscript', () => coordinator.commands.exportTranscript()],
    ['clawAI.showSessionRecap', () => coordinator.commands.showSessionRecap()],
    ['clawAI.sendFeedback', () => coordinator.commands.sendFeedback()],
    ['clawAI.searchRunHistory', () => coordinator.commands.searchRunHistory()],
    ['clawAI.showUsage', () => coordinator.commands.showUsage()],
    ['clawAI.manageScheduledTasks', () => coordinator.automation.manageScheduledTasks()],
    ['clawAI.runSavedWorkflow', () => coordinator.automation.runSavedWorkflow()],
    ['clawAI.createCheckpoint', () => coordinator.commands.createCheckpoint()],
    ['clawAI.restoreCheckpoint', () => coordinator.commands.restoreCheckpoint()],
    ['clawAI.rewindConversation', (arg?: unknown) => coordinator.commands.rewindConversation(arg)],
    ['clawAI.askSideQuestion', () => coordinator.commands.askSideQuestion()],
    ['clawAI.compactConversation', () => coordinator.commands.compactConversation()],
    ['clawAI.selectOutputStyle', () => coordinator.commands.selectOutputStyle()],
    ['clawAI.toggleFocusView', () => coordinator.commands.toggleFocusView()],
    ['clawAI.renameChat', (row?: unknown) => coordinator.commands.renameChat(row)],
    ['clawAI.archiveChat', (row?: unknown) => coordinator.commands.archiveChat(row)],
    ['clawAI.deleteChat', (row?: unknown) => coordinator.commands.deleteChat(row)],
    ['clawAI.browseArchivedChats', () => coordinator.commands.browseArchivedChats()],
    [
      'clawAI.showLogs',
      () => {
        logger.show();
      },
    ],
  ];

  context.subscriptions.push(
    ...commands.map(([command, callback]) => vscode.commands.registerCommand(command, callback)),
  );
}
