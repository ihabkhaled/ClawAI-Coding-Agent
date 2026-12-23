import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { registerProjectMemory } from '../../src/services/features/project-memory-feature';
import { projectMemoryRun, projectNotesFor } from '../../src/services/project-memory-context';
import { SUGGESTED_NOTE_REQUEST } from '../../src/services/project-memory-context.constants';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { FeatureHost } from '../../src/services/feature-host.types';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const editor = vi.hoisted(() => {
  const state = {
    commands: new Map<string, () => Promise<void>>(),
    trusted: true,
    setting: undefined as unknown,
    info: vi.fn(),
    warning: vi.fn(),
    input: vi.fn(),
    pick: vi.fn(),
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  env: { language: 'en' },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => editor.commands.delete(id) };
    },
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warning,
    showInputBox: editor.input,
    showQuickPick: editor.pick,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({ inspect: () => ({ globalValue: editor.setting }) }),
  },
}));

const NOTE = 'Tests run with vitest.';
let base = '';
let root = '';
let disposables: readonly { dispose(): unknown }[] = [];
let threads = 0;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'clawai-project-memory-'));
  root = path.join(base, 'workspace');
  editor.trusted = true;
  editor.setting = undefined;
  for (const mock of [editor.info, editor.warning, editor.input, editor.pick]) {
    mock.mockReset().mockResolvedValue(undefined);
  }
  const host = {
    context: { globalStorageUri: { fsPath: path.join(base, 'state') } },
    logger: { info: vi.fn(), error: vi.fn() },
    state: {
      snapshot: { history: [] },
      subscribe: (listener: (snapshot: unknown) => void) => {
        listener({ generationQueue: { active: [] } });
        return () => undefined;
      },
    },
    workspaceScope: { selectedFolderPath: () => root },
  };
  disposables = registerProjectMemory(host as unknown as FeatureHost);
});

afterEach(() => {
  for (const entry of disposables) entry.dispose();
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
  rmSync(base, { recursive: true, force: true });
});

function event(type: string, payload: Record<string, unknown> = {}): RuntimeEvent {
  return { type, payload } as unknown as RuntimeEvent;
}

/** One run in a new conversation whose answer ends with a suggestion. */
function run(note = NOTE): { preamble: string; seen: string[] } {
  threads += 1;
  const seen: string[] = [];
  const input: RuntimeStudioInput = {
    prompt: 'add a test',
    threadId: `thread-${String(threads)}`,
    requestId: `request-${String(threads)}`,
    signal: new AbortController().signal,
    onEvent: (entry) => {
      seen.push(entry.type);
    },
  };
  const memory = projectMemoryRun(input, () => root);
  const preamble = memory.preamble();
  memory.input.onEvent(event('run.created'));
  memory.input.onEvent(event('model.delta', { text: `Done.\nSuggested project note: ${note}` }));
  memory.input.onEvent(event('run.completed'));
  return { preamble, seen };
}

const command = async (id: string): Promise<void> => {
  await editor.commands.get(id)?.();
};

describe('project memory feature', () => {
  it('saves a suggestion only after the user accepts the exact text', async () => {
    editor.info.mockResolvedValueOnce('Review').mockResolvedValueOnce('Save note');
    const { preamble, seen } = run();

    expect(preamble).toBe(SUGGESTED_NOTE_REQUEST);
    expect(seen).toEqual(['run.created', 'model.delta', 'run.completed']);
    await vi.waitFor(() => {
      expect(projectNotesFor(root)).toContain(`- ${NOTE}`);
    });
    expect(editor.info.mock.calls[1]?.[1]).toEqual({ modal: true, detail: NOTE });
    expect(run().preamble).toContain(`- ${NOTE}`);
  });

  it('saves nothing when the toast or the dialog is dismissed', async () => {
    run();
    await vi.waitFor(() => {
      expect(editor.info).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    editor.info.mockResolvedValueOnce('Review');
    run();
    await vi.waitFor(() => {
      expect(editor.info).toHaveBeenCalledTimes(3);
    });
    expect(projectNotesFor(root)).toBe('');
  });

  it('saves the edited text when the user changes the suggestion', async () => {
    editor.info.mockResolvedValueOnce('Review').mockResolvedValueOnce('Edit note');
    editor.input.mockResolvedValueOnce('Tests run with npm test.');
    run();
    await vi.waitFor(() => {
      expect(projectNotesFor(root)).toContain('- Tests run with npm test.');
    });
    expect(projectNotesFor(root)).not.toContain(NOTE);
  });

  it.each([
    [
      'the setting is off',
      () => {
        editor.setting = false;
      },
    ],
    [
      'the workspace is not trusted',
      () => {
        editor.trusted = false;
      },
    ],
    [
      'zero data retention is on',
      () => {
        zeroRetentionPosture.set({ active: true, source: 'setting' });
      },
    ],
  ])('neither asks for nor offers a suggestion when %s', (_name, arrange) => {
    arrange();
    expect(run().preamble).toBe('');
    expect(editor.info).not.toHaveBeenCalled();
  });

  it('saves nothing when zero data retention starts while the dialog is open', async () => {
    editor.info.mockResolvedValueOnce('Review').mockImplementationOnce(async () => {
      zeroRetentionPosture.set({ active: true, source: 'organization' });
      return 'Save note';
    });
    run();
    await vi.waitFor(() => {
      expect(editor.warning).toHaveBeenCalledTimes(1);
    });
    expect(projectNotesFor(root)).toBe('');
  });

  it('lets the user add, edit and delete a note by hand', async () => {
    editor.input.mockResolvedValueOnce(NOTE);
    await command('clawAI.addProjectNote');
    expect(projectNotesFor(root)).toContain(NOTE);

    const pickNote = async (items: readonly { note?: unknown }[]): Promise<unknown> =>
      items.find((item) => item.note !== undefined);
    editor.pick.mockImplementationOnce(pickNote).mockResolvedValueOnce('Edit note');
    editor.input.mockResolvedValueOnce('Changed.');
    await command('clawAI.showProjectNotes');
    expect(projectNotesFor(root)).toContain('- Changed.');

    editor.pick.mockImplementationOnce(pickNote).mockResolvedValueOnce('Delete');
    editor.warning.mockResolvedValueOnce('Delete');
    await command('clawAI.showProjectNotes');
    expect(projectNotesFor(root)).toBe('');
  });

  it('does nothing by hand in an untrusted workspace', async () => {
    editor.trusted = false;
    await command('clawAI.addProjectNote');
    expect(editor.input).not.toHaveBeenCalled();
    expect(editor.warning).toHaveBeenCalledTimes(1);
  });
});
