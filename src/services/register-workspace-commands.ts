import * as vscode from 'vscode';

import { openAgentTerminal } from '../infrastructure/agent-terminal';

import { toggleFastMode } from './fast-mode-command';
import { groupConversation } from './group-conversation-command';
import { openConversationInNewWindow } from './open-in-new-window-command';
import { FAST_MODE_MEMORY_KEY } from './register-workspace-commands.constants';

import type { FastModeSettings } from '../core/fast-mode.types';
import type { WorkspaceCommandDependencies } from './register-workspace-commands.types';

/**
 * Registers the four workspace commands that close over several services:
 * group a conversation, open it in a new window, toggle Fast mode and open the
 * agent terminal. They live here, not inline in `activate`, so a test can
 * reach the wiring.
 */
export function registerWorkspaceCommands(
  dependencies: WorkspaceCommandDependencies,
): vscode.Disposable[] {
  const { state, threadGroups, historyTree, connectionConfiguration, workspaceState, coordinator } =
    dependencies;
  return [
    vscode.commands.registerCommand('clawAI.groupConversation', () =>
      groupConversation({
        threads: () => state.snapshot.history,
        assignments: () => threadGroups.read(),
        save: async (assignments) => {
          await threadGroups.write(assignments);
          historyTree.refresh();
        },
      }),
    ),
    vscode.commands.registerCommand('clawAI.openConversationInNewWindow', () =>
      openConversationInNewWindow(dependencies.newWindowParts),
    ),
    vscode.commands.registerCommand('clawAI.toggleFastMode', () =>
      toggleFastMode({
        current: () => ({
          routingMode: state.snapshot.routingMode,
          speedMode: state.snapshot.speedMode,
        }),
        apply: async (settings) => {
          await connectionConfiguration.selectRoutingMode(settings.routingMode);
          await connectionConfiguration.selectSpeedMode(settings.speedMode);
          const updated = connectionConfiguration.read();
          state.update({
            routingMode: updated.routingMode,
            selectedModel: updated.selectedModel,
            speedMode: updated.speedMode,
          });
        },
        remembered: () => workspaceState.get<FastModeSettings>(FAST_MODE_MEMORY_KEY),
        remember: async (settings) => {
          await workspaceState.update(FAST_MODE_MEMORY_KEY, settings);
        },
      }),
    ),
    vscode.commands.registerCommand('clawAI.openTerminal', () =>
      openAgentTerminal(
        {
          runAgent: (input) => coordinator.runAgent(input),
          cancel: (requestId) => coordinator.cancel(requestId),
        },
        {
          subscribe: (listener) =>
            state.subscribe((snapshot) => {
              listener(snapshot.agentRuns);
            }),
          currentRuns: () => state.snapshot.agentRuns,
        },
      ),
    ),
  ];
}
