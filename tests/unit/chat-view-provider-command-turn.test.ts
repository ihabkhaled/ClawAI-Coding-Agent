import { describe, expect, it, vi } from 'vitest';

const panel = vi.hoisted(() => ({
  posted: [] as string[],
  receive: undefined as ((message: unknown) => void) | undefined,
}));

vi.mock('vscode', () => ({
  env: { language: 'en' },
  l10n: { t: (message: string) => message },
  ViewColumn: { Active: -1, One: 1 },
  Uri: {
    joinPath: (...segments: { path: string }[]) => ({
      path: segments.map((segment) => segment.path).join('/'),
      toString: () => segments.map((segment) => segment.path).join('/'),
    }),
  },
  window: {
    tabGroups: { all: [] },
    createWebviewPanel: () => ({
      onDidChangeViewState: vi.fn(),
      onDidDispose: vi.fn(),
      webview: {
        asWebviewUri: (uri: unknown) => uri,
        cspSource: 'vscode-webview://test',
        onDidReceiveMessage: (listener: (message: unknown) => void) => {
          panel.receive = listener;
        },
        postMessage: async (message: { type: string }) => {
          panel.posted.push(message.type);
          return true;
        },
      },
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

const REQUEST = '2f1b0c9e-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const turns = () => panel.posted.filter((type) => type === 'commandTurn' || type === 'result');

describe('a command turn for a tab that is still loading', () => {
  it('waits for the panel, which drops what arrives before it is ready', async () => {
    const provider = new ChatViewProvider({ path: '/ext' } as never, state(), {
      openThread: vi.fn(async () => undefined),
    } as never);
    const sessionId = await provider.reveal();
    provider.bindRequest(REQUEST, sessionId);

    await provider.postCommandTurn(REQUEST, 'find bugs', 'Auto');
    await provider.postResult({ content: 'done' }, REQUEST);
    expect(turns()).toEqual([]);

    panel.receive?.({ type: 'ready' });
    await vi.waitFor(() => {
      expect(turns()).toEqual(['commandTurn', 'result']);
    });

    await provider.postResult({ content: 'again' }, REQUEST);
    expect(turns()).toEqual(['commandTurn', 'result', 'result']);
  });

  it('drops a turn cancelled while the tab loads after showing it, never before', async () => {
    panel.posted.length = 0;
    const provider = new ChatViewProvider({ path: '/ext' } as never, state(), {
      openThread: vi.fn(async () => undefined),
    } as never);
    provider.bindRequest(REQUEST, await provider.reveal());

    await provider.postCommandTurn(REQUEST, 'find bugs', 'Auto');
    provider.dropRequest(REQUEST);
    panel.receive?.({ type: 'ready' });

    await vi.waitFor(() => {
      expect(
        panel.posted.filter((type) => type === 'commandTurn' || type === 'requestDropped'),
      ).toEqual(['commandTurn', 'requestDropped']);
    });
  });
});
