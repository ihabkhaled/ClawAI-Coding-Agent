import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A resource-aware configuration double: `workspaceFolderValue` only shows up
 * when `getConfiguration` itself was called with a resource, which is exactly
 * what `vscode.workspace.getConfiguration` does and what this feature depends
 * on — `read()` must pass a resource to see a folder override at all.
 */
const state = vi.hoisted(() => ({
  workspaceValue: new Map<string, unknown>(),
  folderValue: new Map<string, unknown>(),
  folderUpdates: [] as string[],
  folders: [{ uri: 'folder-a' }] as readonly { uri: unknown }[] | undefined,
}));

function configurationFor(resource: unknown) {
  return {
    get: (key: string) =>
      (resource !== undefined ? state.folderValue.get(key) : undefined) ??
      state.workspaceValue.get(key),
    inspect: (key: string) => ({
      workspaceValue: state.workspaceValue.get(key),
      workspaceFolderValue: resource === undefined ? undefined : state.folderValue.get(key),
    }),
    update: vi.fn(async (key: string, value: unknown, target: number) => {
      if (target === 3) {
        state.folderUpdates.push(`${key}:${String(value)}`);
        if (value === undefined) state.folderValue.delete(key);
        else state.folderValue.set(key, value);
        return;
      }
      state.workspaceValue.set(key, value);
    }),
  };
}

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  l10n: { t: (message: string) => message },
  workspace: {
    get workspaceFolders() {
      return state.folders;
    },
    getConfiguration: (_section: string, resource?: unknown) => configurationFor(resource),
  },
}));

import { ConfigurationService } from '../../src/services/configuration-service';

describe('selectedModel/fallbackModels across a workspace folder', () => {
  beforeEach(() => {
    state.workspaceValue.clear();
    state.folderValue.clear();
    state.folderUpdates.length = 0;
    state.folders = [{ uri: 'folder-a' }];
  });

  it('falls back to the workspace value when no folder override exists', () => {
    state.workspaceValue.set('selectedModel', 'OPENAI:gpt');
    expect(new ConfigurationService().read().selectedModel).toBe('OPENAI:gpt');
  });

  it('lets a folder override win over the workspace value, the unchanged default otherwise', () => {
    state.workspaceValue.set('selectedModel', 'OPENAI:gpt');
    state.folderValue.set('selectedModel', 'OLLAMA:qwen3:coder');
    expect(new ConfigurationService().read().selectedModel).toBe('OLLAMA:qwen3:coder');
  });

  it('does the same for fallbackModels', () => {
    state.workspaceValue.set('fallbackModels', ['OPENAI:gpt']);
    state.folderValue.set('fallbackModels', ['OLLAMA:qwen3:coder']);
    expect(new ConfigurationService().read().fallbackModels).toEqual(['OLLAMA:qwen3:coder']);
  });

  it('has nothing to resolve a folder from when no workspace is open', () => {
    state.folders = undefined;
    state.workspaceValue.set('selectedModel', 'OPENAI:gpt');
    state.folderValue.set('selectedModel', 'OLLAMA:qwen3:coder');
    // No resource to read a folder value from: the workspace value is all there is.
    expect(new ConfigurationService().read().selectedModel).toBe('OPENAI:gpt');
  });

  it('clears a stale folder override when the user explicitly picks a new model', async () => {
    state.folderValue.set('selectedModel', 'OLLAMA:qwen3:coder');

    await new ConfigurationService().selectManual('OPENAI:gpt');

    expect(state.folderUpdates).toContain('selectedModel:undefined');
    expect(new ConfigurationService().read().selectedModel).toBe('OPENAI:gpt');
  });

  it('clears a stale folder override when the user switches to a router mode', async () => {
    state.folderValue.set('selectedModel', 'OLLAMA:qwen3:coder');

    await new ConfigurationService().selectRoutingMode('AUTO');

    expect(state.folderUpdates).toContain('selectedModel:undefined');
  });

  it('does not touch the folder scope when there was no override to clear', async () => {
    await new ConfigurationService().selectManual('OPENAI:gpt');

    expect(state.folderUpdates).toEqual([]);
  });
});
