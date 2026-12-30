import { describe, expect, it, vi } from 'vitest';

interface Posted {
  type: string;
  state?: unknown;
  [key: string]: unknown;
}

const tabs = vi.hoisted(() => [] as { posted: unknown[]; receive?: (message: unknown) => void }[]);

const webviewStub = vi.hoisted(() => () => {
  const tab: { posted: unknown[]; receive?: (message: unknown) => void } = { posted: [] };
  const webview = {
    asWebviewUri: (uri: unknown) => uri,
    cspSource: 'vscode-webview://test',
    onDidReceiveMessage: (listener: (message: unknown) => void) => {
      tab.receive = listener;
    },
    postMessage: async (message: unknown) => {
      tab.posted.push(message);
      return true;
    },
  };
  return { tab, webview };
});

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
    createWebviewPanel: () => {
      const { tab, webview } = webviewStub();
      tabs.push(tab);
      return { onDidChangeViewState: vi.fn(), onDidDispose: vi.fn(), webview };
    },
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

function sidebarOf(provider: ChatViewProvider) {
  const { tab, webview } = webviewStub();
  provider.resolveWebviewView({ webview, onDidDispose: vi.fn() } as never);
  return tab;
}

const ofType = (posted: unknown[], ...types: string[]) =>
  (posted as Posted[]).filter((message) => types.includes(message.type));

describe('a message sent from the sidebar', () => {
  it('shows the question and the answer in the tab it opens', async () => {
    tabs.length = 0;
    const provider: ChatViewProvider = new ChatViewProvider({ path: '/ext' } as never, state(), {
      captureAdmission: () => ({}),
      send: async () => {
        await provider.postResult({ content: 'the answer' }, REQUEST);
      },
    } as never);
    const sidebar = sidebarOf(provider);

    sidebar.receive?.({
      type: 'send',
      content: 'what is in this repo',
      contextMode: 'none',
      modelKey: 'AUTO',
      requestId: REQUEST,
    });
    await vi.waitFor(() => {
      expect(ofType(sidebar.posted, 'result')).toHaveLength(1);
    });
    tabs[0]?.receive?.({ type: 'ready' });

    await vi.waitFor(() => {
      expect(ofType(tabs[0]?.posted ?? [], 'commandTurn', 'result')).toMatchObject([
        { type: 'commandTurn', requestId: REQUEST, content: 'what is in this repo' },
        { type: 'result' },
      ]);
    });
    expect(ofType(sidebar.posted, 'commandTurn')).toEqual([]);
  });
});

describe('the run state each panel is given', () => {
  it('leaves out runs that belong to another conversation', async () => {
    tabs.length = 0;
    const extensionState = state();
    const provider = new ChatViewProvider({ path: '/ext' } as never, extensionState, {} as never);
    const sidebar = sidebarOf(provider);
    provider.bindRequest(REQUEST, await provider.reveal());
    await provider.reveal();

    extensionState.update({ agentRuns: { [REQUEST]: { phase: 'reading' } as never } });

    const lastState = (posted: unknown[]) =>
      ofType(posted, 'state').at(-1)?.state as Record<string, unknown>;
    await vi.waitFor(() => {
      expect(lastState(tabs[1]?.posted ?? []).agentRuns).toEqual({});
    });
    expect(lastState(tabs[0]?.posted ?? []).agentRuns).toHaveProperty(REQUEST);
    expect(lastState(sidebar.posted).agentRuns).toHaveProperty(REQUEST);
    expect(lastState(tabs[1]?.posted ?? []).runtime).toBeUndefined();
  });
});

describe('the sidebar conversation', () => {
  const send = (requestId: string) => ({
    type: 'send',
    content: 'hello',
    contextMode: 'none',
    modelKey: 'AUTO',
    requestId,
  });

  it('keeps follow-ups in one tab, and + starts the next one in the sidebar', async () => {
    tabs.length = 0;
    const sent: string[] = [];
    const provider = new ChatViewProvider({ path: '/ext' } as never, state(), {
      captureAdmission: () => ({}),
      send: async ({ sessionId }: { sessionId: string }) => {
        sent.push(sessionId);
      },
    } as never);
    const sidebar = sidebarOf(provider);
    const ask = async (requestId: string, count: number) => {
      sidebar.receive?.(send(requestId));
      await vi.waitFor(() => {
        expect(sent).toHaveLength(count);
      });
    };

    await ask('2f1b0c9e-1a2b-4c3d-8e4f-5a6b7c8d9e01', 1);
    await ask('2f1b0c9e-1a2b-4c3d-8e4f-5a6b7c8d9e02', 2);
    expect(tabs).toHaveLength(1);
    expect(sent[1]).toBe(sent[0]);

    sidebar.receive?.({ type: 'newChat' });
    await vi.waitFor(() => {
      expect(ofType(sidebar.posted, 'newChat')).toHaveLength(1);
    });
    expect(tabs).toHaveLength(1);

    await ask('2f1b0c9e-1a2b-4c3d-8e4f-5a6b7c8d9e03', 3);
    expect(tabs).toHaveLength(2);
    expect(sent[2]).not.toBe(sent[0]);
  });

  it('is told which conversation its answers belong to, and nothing about another tab', async () => {
    tabs.length = 0;
    const provider = new ChatViewProvider({ path: '/ext' } as never, state(), {
      captureAdmission: () => ({}),
      send: async ({ sessionId }: { sessionId: string }) => {
        await provider.updateSession(sessionId, { threadId: 'thread-1' });
      },
    } as never);
    const sidebar = sidebarOf(provider);

    sidebar.receive?.(send(REQUEST));
    await vi.waitFor(() => {
      expect(ofType(sidebar.posted, 'sidebarThread').at(-1)).toEqual({
        type: 'sidebarThread',
        threadId: 'thread-1',
      });
    });

    const told = ofType(sidebar.posted, 'sidebarThread').length;
    await provider.updateSession(await provider.reveal(), { threadId: 'thread-2' });
    expect(ofType(sidebar.posted, 'sidebarThread')).toHaveLength(told);
  });
});
