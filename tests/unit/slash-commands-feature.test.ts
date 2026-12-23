import { beforeEach, describe, expect, it, vi } from 'vitest';

const executeCommand = vi.hoisted(() => vi.fn(async (..._arguments: unknown[]) => undefined));
const listSkills = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  commands: { executeCommand },
  l10n: { t: (message: string) => message },
}));
vi.mock('../../src/services/workspace-skill-catalog', () => ({
  workspaceSkillCatalog: () => ({ list: listSkills }),
}));

import { PANEL_COMMANDS } from '../../src/core/panel-commands.constants';
import { registerSlashCommands } from '../../src/services/features/slash-commands-feature';
import { slashCommandOffers } from '../../src/services/slash-command-offers';
import { SLASH_COMMANDS_EXTRA_ID } from '../../src/services/slash-command-offers.constants';

import type { FeatureHost } from '../../src/services/feature-host.types';

type Handler = (
  payload: unknown,
  panel: { reply: (value: unknown) => Promise<void> },
) => Promise<void>;

function start(): { send: (payload: unknown) => Promise<unknown[]> } {
  let handler: Handler | undefined;
  const host = {
    context: { globalStorageUri: {} },
    workspaceScope: {},
    chatView: {
      extras: {
        on: (id: string, listener: Handler) => {
          expect(id).toBe(SLASH_COMMANDS_EXTRA_ID);
          handler = listener;
          return { dispose: () => undefined };
        },
      },
    },
  } as unknown as FeatureHost;
  registerSlashCommands(host);
  return {
    send: async (payload) => {
      const replies: unknown[] = [];
      await handler?.(payload, {
        reply: async (value) => {
          replies.push(value);
        },
      });
      return replies;
    },
  };
}

describe('the slash commands feature', () => {
  beforeEach(() => {
    executeCommand.mockClear();
    listSkills.mockReset();
    listSkills.mockResolvedValue([{ name: 'verify', description: 'Check it', body: 'b' }]);
  });

  it('describes every panel command and every skill when the panel asks', async () => {
    const [reply] = await start().send({ type: 'list' });

    expect(reply).toEqual({
      commands: slashCommandOffers([{ name: 'verify', description: 'Check it', body: 'b' }]),
    });
    const commands = (reply as { commands: { name: string; panel: boolean }[] }).commands;
    expect(commands.filter(({ panel }) => panel).map(({ name }) => name)).toEqual(
      PANEL_COMMANDS.map(({ name }) => name),
    );
  });

  it.each(PANEL_COMMANDS)('runs /$name as the one fixed editor command', async (entry) => {
    await start().send({ type: 'run', name: entry.name });

    expect(executeCommand).toHaveBeenCalledOnce();
    expect(executeCommand).toHaveBeenCalledWith(
      entry.command,
      ...(entry.argument === undefined ? [] : [entry.argument]),
    );
  });

  it.each(['verify', 'workbench.action.quit', 'clawAI.openChat', '', 'COMPACT'])(
    'runs nothing for the name %j',
    async (name) => {
      await start().send({ type: 'run', name });
      expect(executeCommand).not.toHaveBeenCalled();
    },
  );

  it.each([
    undefined,
    null,
    'run',
    { type: 'run' },
    { type: 'run', name: 'compact', command: 'workbench.action.quit' },
    { type: 'run', name: 'x'.repeat(65) },
    { type: 'list', extra: true },
    { type: 'other' },
  ])('ignores the malformed message %j', async (payload) => {
    const replies = await start().send(payload);

    expect(replies).toEqual([]);
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it('lets a skill in the user profile take the name of a panel command', async () => {
    listSkills.mockResolvedValue([{ name: 'compact', description: 'Mine', body: 'b' }]);

    const [reply] = await start().send({ type: 'list' });
    const compact = (reply as { commands: { name: string; panel: boolean }[] }).commands.filter(
      ({ name }) => name === 'compact',
    );

    expect(compact).toEqual([{ name: 'compact', description: 'Mine', panel: false }]);
  });
});
