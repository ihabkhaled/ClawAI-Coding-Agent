import * as vscode from 'vscode';
import { z } from 'zod';

import { PANEL_COMMANDS } from '../../core/panel-commands.constants';
import { slashCommandOffers } from '../slash-command-offers';
import { SLASH_COMMANDS_EXTRA_ID } from '../slash-command-offers.constants';
import { workspaceSkillCatalog } from '../workspace-skill-catalog';

import type { RegisterFeature } from '../feature-host.types';

const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('list') }).strict(),
  z.object({ type: z.literal('run'), name: z.string().max(64) }).strict(),
]);

/** Runs a name from the fixed table; any other name does nothing. */
async function runPanelCommand(name: string): Promise<void> {
  const found = PANEL_COMMANDS.find((candidate) => candidate.name === name);
  if (found === undefined) return;
  await vscode.commands.executeCommand(
    found.command,
    ...(found.argument === undefined ? [] : [found.argument]),
  );
}

/** `/compact`, `/model` and the like: typed in the message box, run by the editor. */
export const registerSlashCommands: RegisterFeature = (host) => {
  const skills = workspaceSkillCatalog(host.context.globalStorageUri, host.workspaceScope);
  return [
    host.chatView.extras.on(SLASH_COMMANDS_EXTRA_ID, async (payload, panel) => {
      const message = messageSchema.safeParse(payload);
      if (!message.success) return;
      if (message.data.type === 'run') {
        await runPanelCommand(message.data.name);
        return;
      }
      await panel.reply({ commands: slashCommandOffers(await skills.list()) });
    }),
  ];
};
