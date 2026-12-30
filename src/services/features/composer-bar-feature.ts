import * as vscode from 'vscode';
import { z } from 'zod';

import type { RegisterFeature } from '../feature-host.types';

const openAgentsSchema = z.object({ kind: z.literal('openAgents') }).strict();

/** The short menu behind the status bar item. Signed out, the item opens the chat at once. */
export async function showStatusMenu(): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t('Open chat'), run: ['clawAI.openChat'] },
      { label: vscode.l10n.t('Select model'), run: ['clawAI.selectModel'] },
      {
        label: vscode.l10n.t('Permission mode'),
        run: ['workbench.action.openSettings', 'clawAI.permissionMode'],
      },
      { label: vscode.l10n.t('Usage'), run: ['clawAI.showUsage'] },
      { label: vscode.l10n.t('Sign out'), run: ['clawAI.logout'] },
    ],
    { title: 'ClawAI' },
  );
  if (picked === undefined) return;
  const [command, ...args] = picked.run;
  if (command !== undefined) await vscode.commands.executeCommand(command, ...args);
}

/** The one thing the composer bar asks of the editor: show the Agents and Runs view. */
export const registerComposerBar: RegisterFeature = (host) => [
  vscode.commands.registerCommand('clawAI.statusMenu', showStatusMenu),
  host.chatView.extras.on('composer-bar', async (payload) => {
    if (openAgentsSchema.safeParse(payload).success) {
      await vscode.commands.executeCommand('clawAI.agentsOverview.focus');
    }
  }),
];
