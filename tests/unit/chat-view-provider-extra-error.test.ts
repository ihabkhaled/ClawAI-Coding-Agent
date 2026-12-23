import { describe, expect, it, vi } from 'vitest';

const panelQueue = vi.hoisted(() => ({ panels: [] as unknown[] }));
const shown = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('vscode', () => ({
  env: { language: 'en' },
  ViewColumn: { Active: -1 },
  window: {
    tabGroups: { all: [] },
    createWebviewPanel: () => panelQueue.panels.shift(),
    showErrorMessage: shown,
  },
  l10n: { t: (message: string) => message },
  Uri: {
    joinPath: (...segments: { path: string }[]) => ({
      path: segments.map((segment) => segment.path).join('/'),
      toString: () => segments.map((segment) => segment.path).join('/'),
    }),
  },
}));

import { ExtensionState } from '../../src/core/extension-state';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { ChatViewProvider } from '../../src/webview/chat-view-provider';

function state(): ExtensionState {
  return new ExtensionState({
    agentMode: 'AUTO',
    viewDensity: 'full',
    effortMode: 'ULTRA',
    speedMode: '1X',
    agentRun: undefined,
    agentRuns: {},
    approvalRequest: undefined,
    questionRequest: undefined,
    findings: [],
    tasks: [],
    artifacts: [],
    organizationPolicy: undefined,
    backendStatus: 'connected',
    backendUrl: 'https://claw.local',
    busy: false,
    connected: true,
    contextReceipt: undefined,
    entitlements: undefined,
    generationQueue: { active: [], capacity: 2, pending: [] },
    history: [],
    lastError: undefined,
    modelWarnings: [],
    models: [],
    permissionMode: 'MANUAL',
    routingMode: 'MANUAL_MODEL',
    runtime: createRuntimeSnapshot(),
    selectedModel: 'OLLAMA:llama3',
    usage: undefined,
    user: { id: 'user-1' } as never,
    workspaceReadiness: undefined,
    workspaceScope: { folders: [] },
  });
}

function sidebar() {
  const posted: Record<string, unknown>[] = [];
  let receive: (message: unknown) => void = () => undefined;
  const provider = new ChatViewProvider({ path: '/ext' } as never, state(), {} as never);
  provider.resolveWebviewView({
    webview: {
      asWebviewUri: (uri: { toString: () => string }) => uri,
      cspSource: 'vscode-webview://test',
      html: '',
      options: {},
      onDidReceiveMessage: (handler: (message: unknown) => void) => {
        receive = handler;
      },
      postMessage: async (message: Record<string, unknown>) => {
        if (message.type !== 'extra') posted.push(message);
        return true;
      },
    },
    onDidDispose: vi.fn(),
  } as never);
  posted.length = 0;
  return {
    posted,
    provider,
    receive: (message: unknown) => {
      receive(message);
    },
  };
}

describe('a panel extra that fails', () => {
  it('is told to a sighted person as well, not only to the screen reader', async () => {
    const seat = sidebar();
    seat.provider.extras.on('context-meter', async () => {
      throw new Error('The conversation was deleted.');
    });

    seat.receive({ type: 'extra', extra: 'context-meter', payload: {} });

    await vi.waitFor(() => {
      expect(shown).toHaveBeenCalledWith('The conversation was deleted.');
    });
    expect(seat.posted).toEqual([{ type: 'error', message: 'The conversation was deleted.' }]);
  });
});
