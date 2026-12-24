import { describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  badge: undefined as { value: number; tooltip?: string } | undefined,
  viewDispose: vi.fn(),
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
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItem: class {
      description?: string;
      iconPath?: unknown;
      command?: unknown;
      tooltip?: unknown;
      contextValue?: string;
      resourceUri?: unknown;
      constructor(
        readonly label: string,
        readonly collapsibleState?: number,
      ) {}
    },
    ThemeIcon: class {
      constructor(readonly id: string) {}
    },
    Uri: { file: (fsPath: string) => ({ fsPath, scheme: 'file' }) },
    window: {
      createTreeView: () => ({
        set badge(value: { value: number; tooltip?: string } | undefined) {
          mock.badge = value;
        },
        get badge() {
          return mock.badge;
        },
        dispose: mock.viewDispose,
      }),
    },
  };
});

import { ExtensionState, type ExtensionSnapshot } from '../../src/core/extension-state';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { AttentionView } from '../../src/views/attention-view';
import { StateTreeProvider } from '../../src/views/state-tree-provider';

import type { TreeKind } from '../../src/views/state-tree-provider';

const base: ExtensionSnapshot = {
  agentRun: undefined,
  agentRuns: {},
  agentMode: 'AUTO',
  viewDensity: 'full',
  effortMode: 'ULTRA',
  speedMode: '1X',
  approvalRequest: undefined,
  questionRequest: undefined,
  findings: [],
  tasks: [],
  artifacts: [],
  organizationPolicy: undefined,
  backendUrl: 'https://claw.example',
  backendStatus: 'disconnected',
  busy: false,
  connected: false,
  generationQueue: { active: [], capacity: 2, pending: [] },
  routingMode: 'AUTO',
  runtime: createRuntimeSnapshot(),
  selectedModel: '',
  modelWarnings: [],
  models: [],
  permissionMode: 'MANUAL',
  history: [],
  user: undefined,
  entitlements: undefined,
  usage: undefined,
  contextReceipt: undefined,
  workspaceReadiness: undefined,
  workspaceScope: { folders: [] },
  lastError: undefined,
};

interface Row {
  label: string;
  description?: string;
  iconPath?: { id: string };
  command?: { command: string; arguments?: unknown[] };
  tooltip?: string;
  collapsibleState?: number;
}

function open(kind: TreeKind, patch: Partial<ExtensionSnapshot> = {}, ...rest: [never?, never?]) {
  const state = new ExtensionState({ ...base, ...patch });
  const provider = new StateTreeProvider(kind, state, ...rest);
  const rows = (): Row[] => provider.getChildren() as unknown as Row[];
  return { state, provider, rows };
}

const model = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  displayName: key.toUpperCase(),
  provider: 'acme',
  isLocal: false,
  supportsStreaming: true,
  supportsTools: true,
  supportsVision: false,
  ...extra,
});

describe('model view', () => {
  it('always offers the AUTO router first, marked active only in AUTO mode', () => {
    const { rows, state } = open('model');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ label: 'AUTO Router', description: 'active' });
    expect(rows()[0]?.command).toEqual({
      command: 'clawAI.selectModel',
      title: 'Select AUTO Router',
      arguments: ['AUTO'],
    });
    state.update({ routingMode: 'MANUAL_MODEL' });
    expect(rows()[0]?.description).toBe('');
  });

  it('lists each model after AUTO with provider, locality, active mark, icon and pick command', () => {
    const { rows } = open('model', {
      routingMode: 'MANUAL_MODEL',
      selectedModel: 'b',
      models: [model('a'), model('b', { isLocal: true, supportsVision: true })] as never,
    });
    const [, first, second] = rows();
    expect(first).toMatchObject({ label: 'A', description: 'acme · connected' });
    expect(first?.iconPath?.id).toBe('cloud');
    expect(first?.tooltip).toBe('a · Streaming · Tools');
    expect(second).toMatchObject({ label: 'B', description: 'acme · local · active' });
    expect(second?.iconPath?.id).toBe('server-environment');
    expect(second?.tooltip).toContain('Vision');
    expect(second?.command?.arguments).toEqual(['b']);
  });
});

describe('context view', () => {
  it('says nothing was collected before the first receipt', () => {
    expect(
      open('context')
        .rows()
        .map((row) => row.label),
    ).toEqual(['No context collected yet']);
  });

  it('shows a summary, ranged and plain files, and the excluded ones with a reason', () => {
    const { rows } = open('context', {
      contextReceipt: {
        included: [{ path: 'a.ts' }, { path: 'b.ts', startLine: 3, endLine: 9 }],
        excluded: [{ path: '.env', reason: 'secret-shaped' }],
        totalBytes: 42,
      } as never,
    });
    expect(rows().map((row) => row.label)).toEqual([
      '2 files · 42 bytes',
      'a.ts',
      'b.ts:3-9',
      '.env',
    ]);
    expect(rows()[3]).toMatchObject({ description: 'secret-shaped' });
    expect(rows()[3]?.iconPath?.id).toBe('exclude');
  });

  it('marks a row changed or gone when the freshness reader says so, from the live reader', () => {
    const freshness = vi.fn((key: string) =>
      key === 'a.ts'
        ? ('changed' as const)
        : key === 'b.ts'
          ? ('gone' as const)
          : ('fresh' as const),
    );
    const { rows } = open(
      'context',
      {
        contextReceipt: {
          included: [{ path: 'a.ts' }, { path: 'b.ts' }, { path: 'c.ts' }],
          excluded: [],
          totalBytes: 1,
        } as never,
      },
      undefined as never,
      freshness as never,
    );
    const [, a, b, c] = rows();
    expect(a).toMatchObject({ description: 'changed since it was read' });
    expect(a?.iconPath?.id).toBe('warning');
    expect(b).toMatchObject({ description: 'no longer there' });
    expect(b?.iconPath?.id).toBe('error');
    expect(c?.description).toBeUndefined();
    expect(c?.iconPath?.id).toBe('file-code');
  });

  it('caps the excluded list at twenty rows', () => {
    const excluded = Array.from({ length: 30 }, (_, index) => ({
      path: `x${String(index)}`,
      reason: 'r',
    }));
    const { rows } = open('context', {
      contextReceipt: { included: [], excluded, totalBytes: 0 } as never,
    });
    expect(rows()).toHaveLength(21);
  });
});

describe('history view', () => {
  const thread = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra });

  it('shows an empty state', () => {
    expect(open('history').rows()[0]?.label).toBe('No recent conversations');
  });

  it('labels untitled threads, shows the message count, opens by thread id', () => {
    const { rows } = open('history', {
      history: [
        thread('t1', { title: '  Fix bug  ', _count: { messages: 4 } }),
        thread('t2', { title: '   ' }),
      ] as never,
    });
    expect(rows()[0]).toMatchObject({ label: 'Fix bug', description: '4' });
    expect(rows()[0]?.command).toMatchObject({ command: 'clawAI.openChat', arguments: ['t1'] });
    expect(rows()[1]).toMatchObject({ label: 'Untitled conversation', description: '' });
  });

  it('hides archived threads and puts pinned ones first', () => {
    const { rows } = open('history', {
      history: [
        thread('a', { title: 'plain' }),
        thread('b', { title: 'gone', isArchived: true }),
        thread('c', { title: 'pinned', isPinned: true }),
      ] as never,
    });
    expect(rows().map((row) => row.label)).toEqual(['pinned', 'plain']);
  });

  it('folds filed threads into expanded, alphabetical groups whose children are their threads', () => {
    const assignments = { a: 'Zed', b: 'Alpha', c: 'Alpha' };
    const { provider, rows } = open(
      'history',
      {
        history: [
          thread('a', { title: 'one' }),
          thread('b', { title: 'two' }),
          thread('c', { title: 'three' }),
          thread('d', { title: 'loose' }),
        ] as never,
      },
      (() => assignments) as never,
    );
    expect(rows().map((row) => [row.label, row.description])).toEqual([
      ['Alpha', '2'],
      ['Zed', '1'],
      ['loose', ''],
    ]);
    expect(rows()[0]?.collapsibleState).toBe(2);
    const children = provider.getChildren(rows()[0] as never) as unknown as Row[];
    expect(children.map((row) => row.label)).toEqual(['two', 'three']);
  });
});

describe('tasks view', () => {
  it('shows an empty state, then tasks in written order with status icons and notes', () => {
    const { rows, state } = open('tasks');
    expect(rows()[0]?.label).toBe('No tasks yet');
    state.update({
      tasks: [
        { id: '1', title: 'write', status: 'done' },
        { id: '2', title: 'test', status: 'blocked', note: 'needs db' },
        { id: '3', title: 'ship', status: 'in-progress' },
        { id: '4', title: 'later', status: 'pending' },
      ],
    });
    expect(rows().map((row) => [row.label, row.description, row.iconPath?.id])).toEqual([
      ['write', 'done', 'pass-filled'],
      ['test', 'blocked', 'warning'],
      ['ship', 'in-progress', 'sync'],
      ['later', 'pending', 'circle-large-outline'],
    ]);
    expect(rows()[1]?.tooltip).toBe('needs db');
    expect(rows()[0]?.tooltip).toBeUndefined();
  });
});

describe('findings view', () => {
  const finding = (title: string, severity: string, line?: number) => ({
    title,
    severity,
    confidence: 'high',
    path: 'src/a.ts',
    line,
    detail: 'why',
    remediation: 'how',
  });

  it('shows an empty state, then severity icon, path:line and a tooltip with detail and fix', () => {
    const { rows, state } = open('findings');
    expect(rows()[0]?.label).toBe('No findings reported');
    state.update({
      findings: [
        finding('SQLi', 'critical', 7),
        finding('Style', 'low'),
        finding('Meh', 'medium'),
      ] as never,
    });
    expect(rows().map((row) => [row.label, row.description, row.iconPath?.id])).toEqual([
      ['SQLi', 'critical · src/a.ts:7', 'error'],
      ['Style', 'low · src/a.ts', 'info'],
      ['Meh', 'medium · src/a.ts', 'warning'],
    ]);
    expect(rows()[0]?.tooltip).toContain('why');
    expect(rows()[0]?.tooltip).toContain('how');
  });
});

describe('artifacts view', () => {
  it('shows an empty state, then one row per file that opens it with vscode.open', () => {
    const { rows, state } = open('artifacts');
    expect(rows()[0]?.label).toBe('No files delivered yet');
    expect(rows()[0]?.command).toBeUndefined();
    state.update({ artifacts: [{ path: 'out/report.pdf', fsPath: '/w/out/report.pdf' }] });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ label: 'out/report.pdf', tooltip: '/w/out/report.pdf' });
    expect(rows()[0]?.command).toMatchObject({
      command: 'vscode.open',
      arguments: [{ fsPath: '/w/out/report.pdf' }],
    });
  });
});

describe('attention view', () => {
  const approval = { id: 'ap1', kind: 'edit', title: 'Edit a.ts', message: 'm' };

  it('says nothing is waiting, then lists blocked work before queued work', () => {
    const { rows, state } = open('attention');
    expect(rows()[0]?.label).toBe('Nothing is waiting for you');
    state.update({
      approvalRequest: approval as never,
      generationQueue: {
        active: [],
        capacity: 1,
        pending: [{ id: 'q1', prompt: 'later job' }] as never,
      },
    });
    expect(rows().map((row) => [row.label, row.description, row.iconPath?.id])).toEqual([
      ['Edit a.ts', 'Waiting for approval', 'shield'],
      ['later job', 'Waiting its turn', 'watch'],
    ]);
    expect(rows()[0]?.command?.command).toBe('clawAI.openChat');
  });

  it('badges only what has stopped, and clears the badge when it is resolved', () => {
    const state = new ExtensionState({
      ...base,
      generationQueue: { active: [], capacity: 1, pending: [{ id: 'q', prompt: 'p' }] as never },
    });
    const provider = new StateTreeProvider('attention', state);
    const view = new AttentionView('clawAI.attention', provider, state);
    expect(mock.badge).toBeUndefined();
    state.update({ approvalRequest: approval as never });
    expect(mock.badge).toEqual({ value: 1, tooltip: '1 things are waiting for you' });
    state.update({ approvalRequest: undefined });
    expect(mock.badge).toBeUndefined();
    view.dispose();
    expect(mock.viewDispose).toHaveBeenCalled();
  });
});

describe('every state view redraws when the state changes', () => {
  const kinds: TreeKind[] = [
    'model',
    'context',
    'history',
    'attention',
    'tasks',
    'findings',
    'artifacts',
  ];

  it.each(kinds)(
    '%s fires onDidChangeTreeData on a state update and on refresh, and stops after dispose',
    (kind) => {
      const { state, provider } = open(kind);
      const fired = vi.fn();
      provider.onDidChangeTreeData(fired);
      state.update({ busy: true });
      expect(fired).toHaveBeenCalledTimes(1);
      provider.refresh();
      expect(fired).toHaveBeenCalledTimes(2);
      provider.dispose();
      state.update({ busy: false });
      expect(fired).toHaveBeenCalledTimes(2);
    },
  );
});
