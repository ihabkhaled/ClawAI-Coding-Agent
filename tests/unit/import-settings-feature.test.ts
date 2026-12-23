import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  pick: vi.fn(),
  info: vi.fn(),
  trusted: true,
  home: '',
}));

vi.mock('node:os', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  homedir: () => ui.home,
}));

vi.mock('vscode', () => ({
  QuickPickItemKind: { Separator: -1 },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      ui.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  window: { showQuickPick: ui.pick, showInformationMessage: ui.info },
  workspace: {
    get isTrusted() {
      return ui.trusted;
    },
  },
  l10n: {
    t: (message: string, ...values: string[]) =>
      values.reduce((text, value, index) => text.replace(`{${String(index)}}`, value), message),
  },
}));

const { registerImportSettings } =
  await import('../../src/services/features/import-settings-feature');

let project = '';
let storage = '';

function start(): void {
  ui.commands.clear();
  registerImportSettings({
    workspaceScope: { selectedFolderPath: () => project },
    context: { globalStorageUri: { fsPath: storage } },
    logger: { info: vi.fn(), error: vi.fn() },
  } as never);
}

async function run(id: string): Promise<void> {
  await ui.commands.get(id)?.();
}

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'clawai-feature-project-'));
  storage = await mkdtemp(join(tmpdir(), 'clawai-feature-storage-'));
  ui.home = await mkdtemp(join(tmpdir(), 'clawai-feature-home-'));
  ui.trusted = true;
  ui.pick.mockReset();
  ui.info.mockReset();
  await mkdir(join(project, '.claude', 'commands'), { recursive: true });
  await writeFile(join(project, '.claude', 'commands', 'fix.md'), 'Fix it');
  await mkdir(join(ui.home, '.claude', 'commands'), { recursive: true });
  await writeFile(join(ui.home, '.claude', 'commands', 'mine.md'), 'My own command');
  start();
});

afterEach(async () => {
  for (const folder of [project, storage, ui.home])
    await rm(folder, { recursive: true, force: true });
});

describe('the import command', () => {
  it('works on nothing in an untrusted workspace', async () => {
    ui.trusted = false;
    await run('clawAI.importFromOtherAgents');
    expect(ui.pick).not.toHaveBeenCalled();
    expect(ui.info.mock.calls[0]?.[0]).toContain('trusted folder');
  });

  it('shows each item with where it comes from and goes to, and writes nothing until it is ticked', async () => {
    ui.pick.mockResolvedValue(undefined);
    await run('clawAI.importFromOtherAgents');
    const items = ui.pick.mock.calls[0]?.[0] as {
      label: string;
      description: string;
      detail: string;
    }[];
    expect(items.map((item) => item.label).sort()).toEqual(['fix', 'mine']);
    expect(items.find((item) => item.label === 'fix')?.description).toBe(
      'From .claude/commands/fix.md to .clawai/skills/fix.md',
    );
    expect(items.find((item) => item.label === 'fix')?.detail).toContain('Fix it');
    await expect(readFile(join(project, '.clawai', 'skills', 'fix.md'), 'utf8')).rejects.toThrow();
  });

  it('imports the ticked project item and the ticked home item, then undoes both', async () => {
    ui.pick.mockImplementation((items: { plan?: unknown }[]) => Promise.resolve(items));
    await run('clawAI.importFromOtherAgents');
    expect(await readFile(join(project, '.clawai', 'skills', 'fix.md'), 'utf8')).toContain(
      'Fix it',
    );
    expect(await readFile(join(storage, 'skills', 'mine.md'), 'utf8')).toContain('My own command');
    await run('clawAI.undoImportFromOtherAgents');
    await expect(readFile(join(project, '.clawai', 'skills', 'fix.md'), 'utf8')).rejects.toThrow();
    await expect(readFile(join(storage, 'skills', 'mine.md'), 'utf8')).rejects.toThrow();
  });

  it('asks what to do with a name that is taken and keeps the existing file', async () => {
    await mkdir(join(project, '.clawai', 'skills'), { recursive: true });
    await writeFile(join(project, '.clawai', 'skills', 'fix.md'), 'mine');
    ui.pick
      .mockImplementationOnce((items: { plan?: unknown }[]) =>
        Promise.resolve(items.filter((item) => item.plan !== undefined)),
      )
      .mockImplementationOnce((choices: string[]) => Promise.resolve(choices[0]));
    await run('clawAI.importFromOtherAgents');
    expect(await readFile(join(project, '.clawai', 'skills', 'fix.md'), 'utf8')).toBe('mine');
    expect(await readFile(join(project, '.clawai', 'skills', 'fix-imported.md'), 'utf8')).toContain(
      'Fix it',
    );
  });

  it('says so when there is nothing to undo', async () => {
    await run('clawAI.undoImportFromOtherAgents');
    expect(ui.info.mock.calls[0]?.[0]).toBe('Nothing to undo.');
  });
});
