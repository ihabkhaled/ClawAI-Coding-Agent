import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => {
  const state = {
    configured: undefined as ((event: unknown) => void) | undefined,
    info: vi.fn(),
    release: vi.fn(),
    remoteName: undefined as string | undefined,
    setting: undefined as unknown,
    start: vi.fn(),
    trusted: true,
    workspaceValue: undefined as unknown,
  };
  return state;
});

vi.mock('vscode', () => ({
  UIKind: { Desktop: 1, Web: 2 },
  env: {
    uiKind: 1,
    get remoteName() {
      return host.remoteName;
    },
  },
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: host.info },
  workspace: {
    get isTrusted() {
      return host.trusted;
    },
    getConfiguration: () => ({
      inspect: () => ({ globalValue: host.setting, workspaceValue: host.workspaceValue }),
    }),
    onDidChangeConfiguration: (listener: (event: unknown) => void) => {
      host.configured = listener;
      return { dispose: () => undefined };
    },
  },
}));

vi.mock('../../src/infrastructure/keep-awake-helper', () => ({ startKeepAwake: host.start }));

import { KEEP_AWAKE_START_DELAY_MS } from '../../src/core/keep-awake.constants';
import { registerKeepAwake } from '../../src/services/features/keep-awake-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const working = {
  approvalRequest: undefined,
  questionRequest: undefined,
  generationQueue: { active: [{}], capacity: 2, pending: [] },
};

function register() {
  return registerKeepAwake({
    logger: { info: vi.fn() },
    state: {
      snapshot: working,
      subscribe: (listener: (snapshot: unknown) => void) => {
        listener(working);
        return () => undefined;
      },
    },
  } as unknown as FeatureHost);
}

describe('registerKeepAwake', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    host.start.mockReturnValue({ release: host.release });
    host.remoteName = undefined;
    host.setting = true;
    host.trusted = true;
    host.workspaceValue = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the computer awake when the user turned it on, until the window closes', () => {
    const disposables = register();
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(host.start).toHaveBeenCalledTimes(1);

    for (const disposable of disposables) disposable.dispose();
    expect(host.release).toHaveBeenCalledTimes(1);
  });

  it('is off by default, for a project setting and in an untrusted workspace', () => {
    host.setting = undefined;
    host.workspaceValue = true;
    register();
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    host.setting = true;
    host.trusted = false;
    register();
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);

    expect(host.start).not.toHaveBeenCalled();
  });

  it('says in a remote window that it cannot help, and starts nothing there', () => {
    host.remoteName = 'ssh-remote';
    register();
    host.configured?.({ affectsConfiguration: () => true });
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);

    expect(host.info).toHaveBeenCalledTimes(1);
    expect(host.start).not.toHaveBeenCalled();
  });

  it('lets go as soon as the setting is turned off', () => {
    register();
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    host.setting = false;
    host.configured?.({ affectsConfiguration: () => true });

    expect(host.release).toHaveBeenCalledTimes(1);
  });
});
