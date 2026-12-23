import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  global: new Map<string, unknown>(),
  workspace: new Map<string, unknown>(),
  asked: [] as { message: string; detail: string | undefined }[],
  answer: undefined as string | undefined,
}));

vi.mock('vscode', () => {
  const configuration = {
    get: (key: string): unknown => editor.workspace.get(key) ?? editor.global.get(key),
    inspect: (key: string) => ({
      globalValue: editor.global.get(key),
      workspaceValue: editor.workspace.get(key),
    }),
    update: async (key: string, value: unknown) => {
      editor.workspace.set(key, value);
    },
  };
  return {
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    l10n: {
      t: (message: string, ...args: string[]) =>
        message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
    },
    window: {
      showWarningMessage: async (
        message: string,
        options: { detail?: string },
        ...buttons: string[]
      ) => {
        editor.asked.push({ message, detail: options.detail });
        return editor.answer === 'use'
          ? buttons[0]
          : editor.answer === 'keep'
            ? buttons[1]
            : undefined;
      },
    },
    workspace: {
      workspaceFolders: undefined,
      getConfiguration: () => configuration,
    },
  };
});

import {
  answerFolderChoices,
  namedFolderChoices,
  pendingFolderChoices,
  readFolderChoiceRecord,
} from '../../src/core/folder-choices';
import {
  ConfigurationService,
  usePermissionChoiceStore,
} from '../../src/services/configuration-service';
import { FolderChoiceConsent } from '../../src/services/folder-choice-consent';

function privateStore() {
  const values = new Map<string, unknown>();
  return {
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
  };
}

beforeEach(() => {
  editor.global.clear();
  editor.workspace.clear();
  editor.asked.length = 0;
  editor.answer = undefined;
  usePermissionChoiceStore(privateStore());
});

describe('a cloned folder cannot pick the model or the effort silently', () => {
  it('keeps the person own choice until they say yes to the folder values', () => {
    editor.global.set('effortMode', 'MEDIUM');
    editor.workspace.set('effortMode', 'ULTRA');
    editor.workspace.set('selectedModel', 'OPENAI:expensive');
    editor.workspace.set('routingMode', 'MANUAL_MODEL');

    const read = new ConfigurationService().read();

    expect(read.effortMode).toBe('MEDIUM');
    expect(read.selectedModel).toBe('');
    expect(read.routingMode).toBe('AUTO');
  });

  it('uses the folder values after a yes, and only those exact values', async () => {
    editor.workspace.set('effortMode', 'ULTRA');
    const service = new ConfigurationService();
    await service.answerFolderChoices(service.pendingFolderChoices(), true);

    expect(service.read().effortMode).toBe('ULTRA');
    expect(service.pendingFolderChoices()).toEqual([]);

    editor.workspace.set('effortMode', 'HIGH');
    expect(service.pendingFolderChoices()).toHaveLength(1);
    expect(service.read().effortMode).not.toBe('HIGH');
  });

  it('counts a pick made in the extension own picker as the person own yes', async () => {
    const service = new ConfigurationService();

    await service.selectEffortMode('HIGH');
    await service.selectManual('OPENAI:chosen');

    expect(service.read()).toMatchObject({ effortMode: 'HIGH', selectedModel: 'OPENAI:chosen' });
    expect(service.pendingFolderChoices()).toEqual([]);
  });

  it('says nothing when the folder names what the person already has', () => {
    editor.global.set('effortMode', 'ULTRA');
    editor.workspace.set('effortMode', 'ULTRA');

    expect(new ConfigurationService().pendingFolderChoices()).toEqual([]);
  });
});

describe('FolderChoiceConsent', () => {
  it('asks once, names the values as plain text, and remembers a no', async () => {
    editor.workspace.set('selectedModel', 'OPENAI:big [x](command:evil)');
    editor.answer = 'keep';
    const service = new ConfigurationService();
    const consent = new FolderChoiceConsent(service);

    await consent.ensure();
    await consent.ensure();

    expect(editor.asked).toHaveLength(1);
    expect(editor.asked[0]?.message).toContain('model: OPENAI:big');
    expect(editor.asked[0]?.message).not.toContain('](');
    expect(service.read().selectedModel).toBe('');
  });

  it('treats closing the question as keeping the person own choice', async () => {
    editor.global.set('effortMode', 'LOW');
    editor.workspace.set('effortMode', 'ULTRA');
    editor.answer = undefined;
    const service = new ConfigurationService();

    await new FolderChoiceConsent(service).ensure();

    expect(service.read().effortMode).not.toBe('ULTRA');
    expect(service.pendingFolderChoices()).toEqual([]);
  });

  it('applies the folder values after Use', async () => {
    editor.workspace.set('effortMode', 'ULTRA');
    editor.answer = 'use';
    const service = new ConfigurationService();

    await new FolderChoiceConsent(service).ensure();

    expect(service.read().effortMode).toBe('ULTRA');
  });

  it('asks nothing when the folder names nothing', async () => {
    await new FolderChoiceConsent(new ConfigurationService()).ensure();

    expect(editor.asked).toEqual([]);
  });
});

describe('folder choice records', () => {
  const inspect = (key: string) =>
    key === 'effortMode' ? { workspaceValue: 'ULTRA', globalValue: 'LOW' } : undefined;

  it('ignores a stored record of the wrong shape', () => {
    expect(readFolderChoiceRecord('nope')).toEqual({ accepted: {}, declined: {} });
    expect(readFolderChoiceRecord({ accepted: { nothing: 'x', effortMode: 5 } }).accepted).toEqual(
      {},
    );
  });

  it('does not ask again about a value that was declined', () => {
    const named = namedFolderChoices(inspect);
    const declined = answerFolderChoices(readFolderChoiceRecord(undefined), named, false);

    expect(pendingFolderChoices(named, declined)).toEqual([]);
  });
});
