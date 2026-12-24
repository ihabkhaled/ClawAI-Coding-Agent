import { describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  badge: undefined as { value: number; tooltip?: string } | undefined,
  viewDispose: vi.fn(),
  tree: undefined as { getChildren(): unknown[] } | undefined,
}));

vi.mock('vscode', () => {
  class EventEmitter<T> {
    private readonly listeners = new Set<(value: T) => void>();
    readonly event = (listener: (value: T) => void) => {
      this.listeners.add(listener);
      return { dispose: () => this.listeners.delete(listener) };
    };
    fire(value: T): void {
      for (const listener of this.listeners) listener(value);
    }
    dispose(): void {
      this.listeners.clear();
    }
  }
  return {
    l10n: {
      t: (message: string, ...args: unknown[]) =>
        message.replace(/\{(\d+)\}/gu, (_, index: string) => String(args[Number(index)])),
    },
    EventEmitter,
    TreeItem: class {
      id?: string;
      description?: string;
      iconPath?: unknown;
      command?: unknown;
      tooltip?: unknown;
      contextValue?: string;
      constructor(readonly label: string) {}
    },
    ThemeIcon: class {
      constructor(
        readonly id: string,
        readonly color?: unknown,
      ) {}
    },
    ThemeColor: class {
      constructor(readonly id: string) {}
    },
    window: {
      createTreeView: (_id: string, options: { treeDataProvider: typeof mock.tree }) => {
        mock.tree = options.treeDataProvider;
        return {
          set badge(value: { value: number; tooltip?: string } | undefined) {
            mock.badge = value;
          },
          get badge() {
            return mock.badge;
          },
          dispose: mock.viewDispose,
        };
      },
    },
  };
});

import { AgentsOverviewView } from '../../src/views/agents-overview-view';

import type { AgentOverviewRow } from '../../src/core/agents-overview.types';

interface OverviewItem {
  id?: string;
  label: string;
  description?: string;
  contextValue?: string;
  tooltip?: string;
  command?: unknown;
  iconPath: { id: string; color?: { id: string } };
}

const row = (patch: Partial<AgentOverviewRow>): AgentOverviewRow => ({
  id: 'chat:1',
  kind: 'chat',
  title: 'Fix login',
  state: 'running',
  costTokens: undefined,
  waitingOnUser: false,
  actions: ['stop', 'open'],
  updatedAt: 0,
  ...patch,
});

function open(initial: AgentOverviewRow[]) {
  const source = { rows: initial, count: 0, listener: undefined as (() => void) | undefined };
  const view = new AgentsOverviewView('clawAI.agentsOverview', {
    rows: () => source.rows,
    count: () => source.count,
    subscribe: (listener) => {
      source.listener = listener;
      return () => {
        source.listener = undefined;
      };
    },
  });
  const items = () => mock.tree?.getChildren() as unknown as OverviewItem[];
  return { source, view, items };
}

describe('agents overview view', () => {
  it('says nothing is running when there are no rows', () => {
    const { items } = open([]);
    expect(items().map((item) => item.label)).toEqual(['Nothing is running']);
  });

  it('shows label, state, cost, kind icon and an open command per row', () => {
    const { items } = open([
      row({}),
      row({
        id: 'sub-agent:7',
        kind: 'sub-agent',
        title: 'Refactor',
        state: 'queued',
        costTokens: 1200,
      }),
    ]);
    const [chat, sub] = items();
    expect(chat).toMatchObject({
      id: 'chat:1',
      label: 'Fix login',
      description: 'Running · Cost unknown',
      contextValue: 'stop open',
      tooltip: 'Chat · Running',
    });
    expect(chat?.iconPath.id).toBe('comment-discussion');
    expect(chat?.command).toEqual({
      command: 'clawAI.openAgentsOverviewRow',
      title: 'Open',
      arguments: ['chat:1'],
    });
    expect(sub).toMatchObject({ description: 'Queued · 1200 tokens' });
    expect(sub?.iconPath.id).toBe('organization');
  });

  it('highlights a row waiting on the user and gives a row without open no click command', () => {
    const { items } = open([
      row({ state: 'awaiting-approval', waitingOnUser: true, actions: ['approve', 'stop'] }),
    ]);
    const [only] = items();
    expect(only?.iconPath.color?.id).toBe('list.warningForeground');
    expect(only?.tooltip).toBe('Chat · Waiting for approval\nWaiting on you');
    expect(only?.command).toBeUndefined();
    expect(only?.contextValue).toBe('approve stop');
  });

  it('keeps the order the source gives and has no nested rows', () => {
    const { items } = open([
      row({ id: 'b', title: 'second-kind', kind: 'scheduled-run', state: 'scheduled' }),
      row({ id: 'a', title: 'first-kind' }),
    ]);
    expect(items().map((item) => item.label)).toEqual(['second-kind', 'first-kind']);
    expect((mock.tree as never as { getChildren(e: unknown): unknown[] }).getChildren({})).toEqual(
      [],
    );
  });

  it('redraws and re-badges when the source changes, and clears the badge at zero', () => {
    const { source, items } = open([]);
    expect(mock.badge).toBeUndefined();
    source.rows = [row({ waitingOnUser: true })];
    source.count = 2;
    source.listener?.();
    expect(items().map((item) => item.label)).toEqual(['Fix login']);
    expect(mock.badge).toEqual({ value: 2, tooltip: '2 need you' });
    source.count = 0;
    source.listener?.();
    expect(mock.badge).toBeUndefined();
  });

  it('fires onDidChangeTreeData to the host on a source change and unsubscribes on dispose', () => {
    const { source, view } = open([]);
    const provider = mock.tree as unknown as {
      onDidChangeTreeData(listener: () => void): unknown;
    };
    const fired = vi.fn();
    provider.onDidChangeTreeData(fired);
    source.listener?.();
    expect(fired).toHaveBeenCalledTimes(1);
    view.dispose();
    expect(source.listener).toBeUndefined();
    expect(mock.viewDispose).toHaveBeenCalled();
  });
});
