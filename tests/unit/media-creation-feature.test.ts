import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MediaCreationError } from '../../src/backend/media-creation-error';
import { registerMediaCreation } from '../../src/services/features/media-creation-feature';
import { mediaErrorText } from '../../src/services/media-creation-wording';
import { mediaModel } from '../helpers/media-creation';

import type { FeatureHost } from '../../src/services/feature-host.types';

const editor = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  info: vi.fn(),
  warning: vi.fn(),
  input: vi.fn(),
  pick: vi.fn(),
  progress: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  ProgressLocation: { Notification: 15 },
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
    withProgress: editor.progress,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
  },
}));

const catalog = vi.fn(() =>
  Promise.resolve([{ provider: 'GEMINI', modelKey: 'gemini-2.5-flash-image' }]),
);
let connected = true;

beforeEach(() => {
  editor.trusted = true;
  connected = true;
  catalog.mockClear();
  for (const mock of [editor.info, editor.warning, editor.input, editor.pick, editor.progress]) {
    mock.mockReset().mockResolvedValue(undefined);
  }
  const host = {
    logger: { warn: vi.fn() },
    backend: () => ({ getConnectorModels: catalog }),
    state: {
      get snapshot() {
        return { connected };
      },
    },
    studio: { files: {}, transactions: {}, stores: { artifacts: {} } },
    workspaceScope: { snapshot: () => ({ selectedFolderKey: 'workspace-1' }) },
  };
  registerMediaCreation(host as unknown as FeatureHost);
});

const run = async (id: string): Promise<void> => {
  const command = editor.commands.get(id);
  if (command === undefined) throw new Error(`${id} is not registered`);
  await command();
};

function answerEverything(): void {
  editor.pick
    .mockResolvedValueOnce({ value: mediaModel('image') })
    .mockResolvedValueOnce({ value: 'square' });
  editor.input.mockResolvedValueOnce('A lighthouse').mockResolvedValueOnce('art/a.png');
}

describe('the create media commands', () => {
  it('ask nothing without trust or a sign-in', async () => {
    editor.trusted = false;
    await run('clawAI.createImage');
    editor.trusted = true;
    connected = false;
    await run('clawAI.createVideo');
    expect(editor.warning.mock.calls.map(([text]) => text as string)).toEqual([
      expect.stringContaining('trust'),
      expect.stringContaining('Sign in'),
    ]);
    expect(catalog).not.toHaveBeenCalled();
  });

  it('say so when the account has no model of the kind', async () => {
    await run('clawAI.createAudio');
    expect(editor.info).toHaveBeenCalledWith('Your account has no model that can create this.');
    expect(editor.pick).not.toHaveBeenCalled();
  });

  it('name the model, shape, file and plan, and make nothing without a yes', async () => {
    answerEverything();
    await run('clawAI.createImage');
    const [question, options] = editor.warning.mock.calls[0] as [string, { detail: string }];
    expect(question).toContain('Flash Image');
    for (const part of [mediaModel('image').id, 'Square', 'art/a.png', 'uses your ClawAI plan']) {
      expect(options.detail).toContain(part);
    }
    expect(editor.progress).not.toHaveBeenCalled();
  });

  it('start after a yes, and can be used again after a failure', async () => {
    editor.progress.mockRejectedValue(new MediaCreationError('REFUSED', 'no', 'Not allowed.'));
    for (let round = 0; round < 2; round += 1) {
      answerEverything();
      editor.warning.mockResolvedValueOnce('Create');
      await run('clawAI.createImage');
    }
    expect(editor.progress).toHaveBeenCalledTimes(2);
    expect(editor.warning).toHaveBeenLastCalledWith(
      'ClawAI refused this request for safety reasons. Not allowed.',
    );
  });
});

describe('the wording of a failure', () => {
  it('never turns text of the server into a link', () => {
    const error = new MediaCreationError('FAILED', 'x', '[pay](https://evil.test)');
    expect(mediaErrorText(error)).not.toContain('](');
  });

  it('tells the three ends of a stop apart', () => {
    const texts = (['stopped', 'finished', 'unknown'] as const).map((server) =>
      mediaErrorText(new MediaCreationError('CANCELLED', 'x', undefined, server)),
    );
    expect(new Set(texts).size).toBe(3);
    expect(texts[2]).toContain('may still finish');
  });
});
