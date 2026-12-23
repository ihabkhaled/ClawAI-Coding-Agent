import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  pick: vi.fn(),
  execute: vi.fn(),
}));

vi.mock('vscode', () => ({
  QuickPickItemKind: { Separator: -1 },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      ui.commands.set(id, run);
      return { dispose: () => undefined };
    },
    executeCommand: ui.execute,
  },
  l10n: { t: (message: string) => message },
  window: { showQuickPick: ui.pick },
}));

import { registerShowFeatures } from '../../src/services/features/show-features-feature';
import { featureGroups } from '../../src/services/show-features-groups';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface Manifest {
  readonly contributes: {
    readonly commands: readonly { command: string; title: string }[];
    readonly menus: { readonly commandPalette: readonly { command: string; when: string }[] };
  };
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;
const english = JSON.parse(readFileSync('package.nls.json', 'utf8')) as Record<string, string>;

function titleOf(command: string): string | undefined {
  const raw = manifest.contributes.commands.find((entry) => entry.command === command)?.title;
  const key = /^%(.+)%$/u.exec(raw ?? '')?.[1];
  return key === undefined ? raw : english[key];
}

beforeEach(() => {
  ui.commands.clear();
  ui.pick.mockReset();
  ui.execute.mockReset();
});

describe('What Can I Do Here?', () => {
  it('is a contributed command and registers itself', () => {
    expect(titleOf('clawAI.showFeatures')).toBe('What Can I Do Here?');
    registerShowFeatures({} as FeatureHost);
    expect(ui.commands.has('clawAI.showFeatures')).toBe(true);
  });

  it('groups what ClawAI does by intent, in one list', () => {
    expect(featureGroups().map((group) => group.heading)).toEqual([
      'Ask',
      'Change',
      'Review',
      'Undo',
      'Connect',
      'Create',
      'Automate',
      'Settings',
    ]);
  });

  it('names every entry exactly as its command is titled, and every command exists', () => {
    for (const group of featureGroups()) {
      for (const entry of group.entries) {
        expect(titleOf(entry.command), entry.command).toBe(entry.label);
      }
    }
  });

  it('lists a command once', () => {
    const commands = featureGroups().flatMap((group) => group.entries.map((e) => e.command));
    expect(new Set(commands).size).toBe(commands.length);
  });

  it('runs the picked command and nothing when the list is closed', async () => {
    registerShowFeatures({} as FeatureHost);
    const run = ui.commands.get('clawAI.showFeatures');
    ui.pick.mockImplementationOnce(async (items: readonly { label: string; entry?: unknown }[]) =>
      items.find((item) => item.label === 'Connect a Platform'),
    );
    await run?.();
    expect(ui.execute).toHaveBeenCalledExactlyOnceWith('clawAI.connectPlatform');
    ui.execute.mockReset();
    ui.pick.mockResolvedValueOnce(undefined);
    await run?.();
    ui.pick.mockResolvedValueOnce({ label: 'Ask', kind: -1 });
    await run?.();
    expect(ui.execute).not.toHaveBeenCalled();
  });
});

describe('commands shown in the palette only when they can be used', () => {
  const when = (command: string): string | undefined =>
    manifest.contributes.menus.commandPalette.find((entry) => entry.command === command)?.when;

  it.each([
    ['clawAI.sendPlanComments', 'resourceScheme == clawai-plan'],
    ['clawAI.approvePlan', 'resourceScheme == clawai-plan'],
    ['clawAI.ciWatch.stop', 'clawAI.ciWatchRunning'],
    ['clawAI.reviewedAutoMode.turnOff', 'config.clawAI.reviewedAutoMode.enabled'],
    ['clawAI.modelTeam.turnOff', 'config.clawAI.modelTeam.enabled'],
    ['clawAI.modelTeam.reviewNow', 'config.clawAI.modelTeam.enabled'],
    ['clawAI.modelTeam.openLog', 'config.clawAI.modelTeam.enabled'],
    ['clawAI.modelTeam.withdrawConsent', 'config.clawAI.modelTeam.enabled'],
  ])('%s needs %s', (command, condition) => {
    expect(when(command)).toContain(condition);
  });
});
