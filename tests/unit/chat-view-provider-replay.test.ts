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

function sidebar() {
  const posted: string[] = [];
  let receive: ((message: unknown) => void) | undefined;
  const view = {
    onDidDispose: vi.fn(),
    webview: {
      asWebviewUri: (uri: unknown) => uri,
      cspSource: 'vscode-webview://test',
      onDidReceiveMessage: (listener: (message: unknown) => void) => {
        receive = listener;
      },
      postMessage: async (message: { type: string }) => {
        posted.push(message.type);
        return true;
      },
    },
  };
  return {
    view: view as never,
    turns: () => posted.filter((type) => type === 'commandTurn' || type === 'result'),
    ready: () => receive?.({ type: 'ready' }),
  };
}

const provider = () => new ChatViewProvider({ path: '/ext' } as never, state(), {} as never);

describe('a run no panel asked for', () => {
  it('is shown by a sidebar opened after it ran, then followed live', async () => {
    const chat = provider();
    chat.keepRequest(REQUEST);
    await chat.postCommandTurn(REQUEST, 'resume', '');
    await chat.postResult({ content: 'done' }, REQUEST);

    const opened = sidebar();
    chat.resolveWebviewView(opened.view);
    expect(opened.turns()).toEqual([]);
    opened.ready();
    await vi.waitFor(() => {
      expect(opened.turns()).toEqual(['commandTurn', 'result']);
    });

    await chat.postResult({ content: 'later' }, REQUEST);
    expect(opened.turns()).toEqual(['commandTurn', 'result', 'result']);
  });

  it('is forgotten on an account reset', async () => {
    const chat = provider();
    chat.keepRequest(REQUEST);
    await chat.postCommandTurn(REQUEST, 'resume', '');
    chat.resetAccountState();

    const opened = sidebar();
    chat.resolveWebviewView(opened.view);
    opened.ready();
    await chat.postResult({ content: 'later' }, 'another');
    expect(opened.turns()).toEqual(['result']);
  });

  it('is not shown again after it ended and a panel saw it', async () => {
    const chat = provider();
    const first = sidebar();
    chat.resolveWebviewView(first.view);
    first.ready();
    chat.keepRequest(REQUEST);
    await chat.postCommandTurn(REQUEST, 'resume', '');
    await chat.postResult({ content: 'done' }, REQUEST);
    chat.releaseRequest(REQUEST);

    const reloaded = sidebar();
    chat.resolveWebviewView(reloaded.view);
    reloaded.ready();
    await chat.postResult({ content: 'later' }, 'another');
    expect(reloaded.turns()).toEqual(['result']);
  });

  it('is shown once when it ended before any panel opened', async () => {
    const chat = provider();
    chat.keepRequest(REQUEST);
    await chat.postCommandTurn(REQUEST, 'resume', '');
    chat.releaseRequest(REQUEST);

    const opened = sidebar();
    chat.resolveWebviewView(opened.view);
    opened.ready();
    await vi.waitFor(() => {
      expect(opened.turns()).toEqual(['commandTurn']);
    });

    const reloaded = sidebar();
    chat.resolveWebviewView(reloaded.view);
    reloaded.ready();
    await chat.postResult({ content: 'later' }, 'another');
    expect(reloaded.turns()).toEqual(['result']);
  });

  it('is forgotten when the user moves to another conversation', async () => {
    const chat = provider();
    chat.keepRequest(REQUEST);
    await chat.postCommandTurn(REQUEST, 'resume', '');
    await chat.revealThread('thread-2', 'Other').catch(() => undefined);

    const opened = sidebar();
    chat.resolveWebviewView(opened.view);
    opened.ready();
    await chat.postResult({ content: 'later' }, 'another');
    expect(opened.turns()).toEqual(['result']);
  });
});
