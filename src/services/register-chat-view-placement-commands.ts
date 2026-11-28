import * as vscode from 'vscode';

import { moveChatViewToSideBar } from './chat-view-placement-command';

import type { ChatViewPlacementPorts } from './chat-view-placement-command.types';

const PORTS: ChatViewPlacementPorts = {
  execute: (command, ...args) => vscode.commands.executeCommand(command, ...args),
};

/** The two palette commands that put the chat view in either side bar. */
export function registerChatViewPlacementCommands(): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('clawAI.moveChatToSecondarySideBar', async () => {
      await moveChatViewToSideBar('secondary', PORTS);
    }),
    vscode.commands.registerCommand('clawAI.moveChatToPrimarySideBar', async () => {
      await moveChatViewToSideBar('primary', PORTS);
    }),
  ];
}
