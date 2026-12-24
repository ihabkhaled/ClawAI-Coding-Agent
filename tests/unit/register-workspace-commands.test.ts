import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, () => unknown>(),
  groupConversation: vi.fn(async (_dependencies: unknown) => undefined),
  openConversationInNewWindow: vi.fn(async (_parts: unknown) => undefined),
  openAgentTerminal: vi.fn((_agent: unknown, _state: unknown) => ({ name: 'terminal' })),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: vi.fn(async () => undefined) },
  commands: {
    registerCommand: (id: string, handler: () => unknown) => {
      mocks.handlers.set(id, handler);
      return { dispose: vi.fn(), id };
    },
  },
}));
vi.mock('../../src/services/group-conversation-command', () => ({
  groupConversation: mocks.groupConversation,
}));
vi.mock('../../src/services/open-in-new-window-command', () => ({
  openConversationInNewWindow: mocks.openConversationInNewWindow,
}));
vi.mock('../../src/infrastructure/agent-terminal', () => ({
  openAgentTerminal: mocks.openAgentTerminal,
}));

import { FAST_MODE, FAST_MODE_FALLBACK } from '../../src/core/fast-mode';
import { registerWorkspaceCommands } from '../../src/services/register-workspace-commands';
import { FAST_MODE_MEMORY_KEY } from '../../src/services/register-workspace-commands.constants';

import type { FastModeSettings } from '../../src/core/fast-mode.types';
import type { WorkspaceCommandDependencies } from '../../src/services/register-workspace-commands.types';

interface Harness {
  readonly dependencies: WorkspaceCommandDependencies;
  readonly calls: string[];
  readonly snapshot: Record<string, unknown>;
  readonly memory: Map<string, unknown>;
  readonly update: ReturnType<typeof vi.fn>;
  readonly listeners: ((snapshot: { agentRuns: unknown }) => void)[];
}

function build(initial: FastModeSettings): Harness {
  const calls: string[] = [];
  const memory = new Map<string, unknown>();
  const listeners: ((snapshot: { agentRuns: unknown }) => void)[] = [];
  const snapshot: Record<string, unknown> = {
    history: [{ id: 'a' }],
    routingMode: initial.routingMode,
    speedMode: initial.speedMode,
    agentRuns: ['run-1'],
  };
  const update = vi.fn((patch: unknown) => {
    calls.push(`state.update:${JSON.stringify(patch)}`);
  });
  const dependencies = {
    state: {
      get snapshot() {
        return snapshot;
      },
      update,
      subscribe: (listener: (value: { agentRuns: unknown }) => void) => {
        listeners.push(listener);
        return { dispose: vi.fn() };
      },
    },
    threadGroups: {
      read: vi.fn(() => ({ a: 'work' })),
      write: vi.fn(async (assignments: unknown) => {
        calls.push(`write:${JSON.stringify(assignments)}`);
      }),
    },
    historyTree: {
      refresh: vi.fn(() => {
        calls.push('refresh');
      }),
    },
    newWindowParts: { marker: 'parts' },
    connectionConfiguration: {
      selectRoutingMode: vi.fn(async (mode: string) => {
        calls.push(`routing:${mode}`);
      }),
      selectSpeedMode: vi.fn(async (mode: string) => {
        calls.push(`speed:${mode}`);
      }),
      read: vi.fn(() => ({
        routingMode: 'RE-READ',
        selectedModel: 'model-x',
        speedMode: 'SPEED-READ',
      })),
    },
    workspaceState: {
      get: (key: string) => memory.get(key),
      update: async (key: string, value: unknown) => {
        calls.push(`remember:${JSON.stringify(value)}`);
        if (value === undefined) memory.delete(key);
        else memory.set(key, value);
      },
    },
    coordinator: { runAgent: vi.fn(async () => 'ran'), cancel: vi.fn(() => 'cancelled') },
  } as unknown as WorkspaceCommandDependencies;
  return { dependencies, calls, snapshot, memory, update, listeners };
}

function run(id: string): unknown {
  const handler = mocks.handlers.get(id);
  if (handler === undefined) throw new Error(`not registered: ${id}`);
  return handler();
}

beforeEach(() => {
  mocks.handlers.clear();
  vi.clearAllMocks();
});

describe('registerWorkspaceCommands', () => {
  it('registers exactly the four commands and returns their disposables', () => {
    const disposables = registerWorkspaceCommands(build(FAST_MODE_FALLBACK).dependencies);

    expect([...mocks.handlers.keys()].sort()).toEqual([
      'clawAI.groupConversation',
      'clawAI.openConversationInNewWindow',
      'clawAI.openTerminal',
      'clawAI.toggleFastMode',
    ]);
    expect(disposables).toHaveLength(4);
  });

  it('clawAI.groupConversation reads threads lazily and saves then refreshes', async () => {
    const harness = build(FAST_MODE_FALLBACK);
    registerWorkspaceCommands(harness.dependencies);
    harness.snapshot.history = [{ id: 'old' }];
    await run('clawAI.groupConversation');
    const passed = mocks.groupConversation.mock.calls[0]?.[0] as {
      threads: () => unknown;
      assignments: () => unknown;
      save: (assignments: unknown) => Promise<void>;
    };

    harness.snapshot.history = [{ id: 'new' }];
    expect(passed.threads()).toEqual([{ id: 'new' }]);
    expect(passed.assignments()).toEqual({ a: 'work' });
    await passed.save({ a: 'home' });
    expect(harness.calls).toEqual(['write:{"a":"home"}', 'refresh']);
  });

  it('clawAI.openConversationInNewWindow passes the same parts object through', async () => {
    const harness = build(FAST_MODE_FALLBACK);
    registerWorkspaceCommands(harness.dependencies);
    await run('clawAI.openConversationInNewWindow');

    expect(mocks.openConversationInNewWindow).toHaveBeenCalledTimes(1);
    expect(mocks.openConversationInNewWindow.mock.calls[0]?.[0]).toBe(
      harness.dependencies.newWindowParts,
    );
  });

  it('clawAI.toggleFastMode on: remembers the old pair, applies routing then speed, then updates state', async () => {
    const before: FastModeSettings = { routingMode: 'HIGH_REASONING', speedMode: '1.5X' };
    const harness = build(before);
    registerWorkspaceCommands(harness.dependencies);
    await run('clawAI.toggleFastMode');

    expect(harness.calls).toEqual([
      `remember:${JSON.stringify(before)}`,
      `routing:${FAST_MODE.routingMode}`,
      `speed:${FAST_MODE.speedMode}`,
      'state.update:{"routingMode":"RE-READ","selectedModel":"model-x","speedMode":"SPEED-READ"}',
    ]);
    expect(harness.memory.get(FAST_MODE_MEMORY_KEY)).toEqual(before);
  });

  it('clawAI.toggleFastMode off: restores the remembered pair and clears the memory', async () => {
    const before: FastModeSettings = { routingMode: 'HIGH_REASONING', speedMode: '1.5X' };
    const harness = build(FAST_MODE);
    harness.memory.set(FAST_MODE_MEMORY_KEY, before);
    registerWorkspaceCommands(harness.dependencies);
    await run('clawAI.toggleFastMode');

    expect(harness.calls).toEqual([
      `routing:${before.routingMode}`,
      `speed:${before.speedMode}`,
      'state.update:{"routingMode":"RE-READ","selectedModel":"model-x","speedMode":"SPEED-READ"}',
      'remember:undefined',
    ]);
    expect(harness.memory.has(FAST_MODE_MEMORY_KEY)).toBe(false);
  });

  it('clawAI.openTerminal delegates to the coordinator and reads the live snapshot', async () => {
    const harness = build(FAST_MODE_FALLBACK);
    registerWorkspaceCommands(harness.dependencies);
    run('clawAI.openTerminal');
    const [agent, runs] = mocks.openAgentTerminal.mock.calls[0] as unknown as [
      { runAgent: (input: unknown) => unknown; cancel: (id: string) => unknown },
      {
        subscribe: (listener: (value: unknown) => void) => unknown;
        currentRuns: () => unknown;
      },
    ];
    const input = { prompt: 'go' };

    expect(await agent.runAgent(input)).toBe('ran');
    expect(harness.dependencies.coordinator.runAgent).toHaveBeenCalledWith(input);
    expect(agent.cancel('req-1')).toBe('cancelled');
    expect(harness.dependencies.coordinator.cancel).toHaveBeenCalledWith('req-1');

    const received: unknown[] = [];
    runs.subscribe((value) => received.push(value));
    harness.listeners[0]?.({ agentRuns: ['run-2'] });
    expect(received).toEqual([['run-2']]);

    harness.snapshot.agentRuns = ['live'];
    expect(runs.currentRuns()).toEqual(['live']);
  });
});
