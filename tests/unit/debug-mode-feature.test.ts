import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  warning: vi.fn(async (_message: string) => undefined),
  info: vi.fn(async (_message: string) => undefined),
  status: { text: '', command: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() },
  workspace: { isTrusted: true },
  askForBug: vi.fn(),
  askForEvidence: vi.fn(),
  announce: vi.fn(),
  scan: vi.fn(),
  runTurn: vi.fn(),
  openConversation: vi.fn(),
}));

vi.mock('vscode', () => ({
  StatusBarAlignment: { Left: 1 },
  commands: {
    registerCommand: (id: string, handler: () => Promise<void>) => {
      mocks.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: {
    createStatusBarItem: () => mocks.status,
    showInformationMessage: mocks.info,
    showWarningMessage: mocks.warning,
    showErrorMessage: vi.fn(),
  },
  workspace: mocks.workspace,
}));

vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/debug-mode-input', () => ({
  askForBug: mocks.askForBug,
  askForEvidence: mocks.askForEvidence,
}));
vi.mock('../../src/services/debug-mode-files', () => ({
  scanForProbes: mocks.scan,
  removeProbes: vi.fn(),
}));
vi.mock('../../src/services/debug-mode-notices', () => ({
  announceDebugNotice: mocks.announce,
  debugStatusText: () => 'status',
  pickDebugAction: vi.fn(),
  showProbeLines: vi.fn(),
}));
vi.mock('../../src/services/goal-mode-host', () => ({
  goalModePorts: () => ({
    openConversation: mocks.openConversation,
    runTurn: mocks.runTurn,
  }),
}));
vi.mock('../../src/infrastructure/vscode-terminal-capture', () => ({
  VscodeTerminalTracker: class {
    dispose(): undefined {
      return undefined;
    }
  },
}));

import { DEBUG_MODE_RECORD_KEY } from '../../src/services/debug-mode.constants';
import { registerDebugMode } from '../../src/services/features/debug-mode-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

function harness(
  options: {
    mode?: string;
    agentMode?: string;
    folder?: string | undefined;
    stored?: unknown;
  } = {},
) {
  const store = new Map<string, unknown>();
  if (options.stored !== undefined) store.set(DEBUG_MODE_RECORD_KEY, options.stored);
  const host = {
    configuration: {
      read: () => ({ agentMode: options.agentMode ?? 'AGENT', permissionMode: 'ASK' }),
    },
    context: {
      workspaceState: {
        get: (key: string) => store.get(key),
        update: async (key: string, value: unknown) => {
          if (value === undefined) store.delete(key);
          else store.set(key, value);
        },
      },
    },
    coordinator: {
      captureAdmission: () => ({ boundarySignal: new AbortController().signal }),
      openChat: vi.fn(async () => 'session-1'),
    },
    chatView: { holdsThread: () => true },
    logger: { warn: vi.fn() },
    state: {
      snapshot: { runtime: { protocolSelection: { mode: options.mode ?? 'runtime-v2' } } },
    },
    workspaceScope: {
      snapshot: () => ({
        selectedFolderKey: 'folder' in options ? options.folder : 'root',
      }),
    },
  } as unknown as FeatureHost;
  return { host, store };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.commands.clear();
  mocks.workspace.isTrusted = true;
  mocks.scan.mockResolvedValue({ files: [], complete: true });
  mocks.openConversation.mockResolvedValue({ sessionId: 's', threadId: 't' });
  mocks.runTurn.mockResolvedValue('completed');
});

async function run(id: string): Promise<void> {
  await mocks.commands.get(id)?.();
}

describe('debug mode feature', () => {
  it('registers both commands and the feature itself', () => {
    const { host } = harness();
    expect(registerDebugMode(host)).toHaveLength(3);
    expect([...mocks.commands.keys()].sort()).toEqual([
      'clawAI.debugModeActions',
      'clawAI.startDebugMode',
    ]);
  });

  it.each([
    ['an untrusted workspace', { trusted: false }, 'needs a trusted workspace'],
    ['no folder', { folder: undefined }, 'Open a folder'],
    ['the legacy protocol', { mode: 'legacy' }, 'does not support debug mode yet'],
    ['Plan mode', { agentMode: 'PLAN' }, 'cannot work in Plan mode'],
  ])('refuses to start with %s and asks nothing', async (_name, options, text) => {
    const { trusted, ...rest } = options as { trusted?: boolean } & Record<string, unknown>;
    mocks.workspace.isTrusted = trusted ?? true;
    registerDebugMode(harness(rest).host);
    await run('clawAI.startDebugMode');
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining(text));
    expect(mocks.askForBug).not.toHaveBeenCalled();
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('does nothing when the user backs out of the questions', async () => {
    registerDebugMode(harness().host);
    mocks.askForBug.mockResolvedValue(undefined);
    await run('clawAI.startDebugMode');
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('saves the tag before the first turn and clears it when the search is clean', async () => {
    const { host, store } = harness();
    registerDebugMode(host);
    mocks.askForBug.mockResolvedValue({ description: 'login fails', reproduction: 'agent' });
    let saved: unknown;
    mocks.runTurn.mockImplementation(async (prompt: string) => {
      saved = store.get(DEBUG_MODE_RECORD_KEY);
      expect(prompt).toContain('login fails');
      return 'completed';
    });
    await run('clawAI.startDebugMode');
    expect(saved).toMatchObject({ tag: expect.stringMatching(/^CLAW_DEBUG_[0-9a-f]{12}$/u) });
    expect(store.has(DEBUG_MODE_RECORD_KEY)).toBe(false);
    expect(mocks.status.hide).toHaveBeenCalled();
  });

  it('keeps the tag and offers the lines when the search finds one', async () => {
    const { host, store } = harness();
    registerDebugMode(host);
    mocks.askForBug.mockResolvedValue({ description: 'bug', reproduction: 'agent' });
    mocks.scan.mockResolvedValue({
      files: [
        { uri: 'file:///a.ts', label: 'a.ts', lines: [{ line: 1, text: 'x', removable: true }] },
      ],
      complete: true,
    });
    await run('clawAI.startDebugMode');
    expect(store.has(DEBUG_MODE_RECORD_KEY)).toBe(true);
    expect(mocks.announce).toHaveBeenCalledWith(expect.objectContaining({ kind: 'leftovers' }));
    await run('clawAI.startDebugMode');
    expect(mocks.warning).toHaveBeenCalledWith('Debug mode is already running.');
  });

  it('searches for the lines of a session a reload cut off', async () => {
    const { host } = harness({
      stored: { tag: 'CLAW_DEBUG_0123456789ab', startedAt: 5 },
    });
    mocks.scan.mockResolvedValue({
      files: [
        { uri: 'file:///a.ts', label: 'a.ts', lines: [{ line: 1, text: 'x', removable: true }] },
      ],
      complete: true,
    });
    registerDebugMode(host);
    await vi.waitFor(() => {
      expect(mocks.scan).toHaveBeenCalled();
    });
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('drops a stored record that is not a valid tag, and does not search with it', async () => {
    const { host, store } = harness({ stored: { tag: '../../etc', startedAt: 5 } });
    registerDebugMode(host);
    await vi.waitFor(() => {
      expect(store.has(DEBUG_MODE_RECORD_KEY)).toBe(false);
    });
    expect(mocks.scan).not.toHaveBeenCalled();
  });

  it('does not resume in an untrusted workspace', async () => {
    mocks.workspace.isTrusted = false;
    const { host, store } = harness({ stored: { tag: 'CLAW_DEBUG_0123456789ab', startedAt: 5 } });
    registerDebugMode(host);
    await Promise.resolve();
    expect(mocks.scan).not.toHaveBeenCalled();
    expect(store.has(DEBUG_MODE_RECORD_KEY)).toBe(true);
  });

  it('says so when the actions are opened with no session', async () => {
    registerDebugMode(harness().host);
    await run('clawAI.debugModeActions');
    expect(mocks.info).toHaveBeenCalledWith('Debug mode is not running.');
  });
});
