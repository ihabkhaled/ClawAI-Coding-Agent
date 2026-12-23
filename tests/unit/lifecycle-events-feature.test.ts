import { describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => {
  const state = { hooks: undefined as unknown, warn: vi.fn() };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string, ...values: string[]) => message.replace('{0}', values[0] ?? '') },
  window: { showWarningMessage: settings.warn },
  workspace: {
    getConfiguration: () => ({ inspect: () => ({ globalValue: settings.hooks }) }),
    onDidChangeConfiguration: () => ({ dispose: () => undefined }),
  },
}));

import { registerLifecycleEvents } from '../../src/services/features/lifecycle-events-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface Choice {
  connected: boolean;
  routingMode: string;
  selectedModel: string;
  user: { id: string } | undefined;
}

const signedIn: Choice = {
  connected: true,
  routingMode: 'AUTO',
  selectedModel: '',
  user: { id: 'user-1' },
};

function harness(initial: Choice) {
  const emit = vi.fn(async () => ({ blocked: false, reason: 'passed' }) as const);
  const listeners = new Set<(snapshot: Choice) => void>();
  const host = {
    state: {
      subscribe: (listener: (snapshot: Choice) => void) => {
        listeners.add(listener);
        listener(initial);
        return () => listeners.delete(listener);
      },
    },
    studio: { hooks: { emit } },
  } as unknown as FeatureHost;
  const disposables = registerLifecycleEvents(host);
  return {
    emit,
    disposables,
    change: (snapshot: Choice) => {
      for (const listener of listeners) listener(snapshot);
    },
  };
}

describe('registerLifecycleEvents', () => {
  it('announces the model the user switched to, once', () => {
    const { emit, change } = harness(signedIn);
    const manual = { ...signedIn, routingMode: 'MANUAL_MODEL', selectedModel: 'OPENAI:one' };

    change(manual);
    change({ ...manual });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      event: 'model-switch',
      from: 'AUTO',
      to: 'OPENAI:one',
      reason: 'user',
    });
  });

  it('is silent when connecting, signing out or changing account moves the model', () => {
    const { emit, change } = harness({ ...signedIn, connected: false, routingMode: 'LOCAL_ONLY' });

    change(signedIn);
    change({
      ...signedIn,
      routingMode: 'MANUAL_MODEL',
      selectedModel: 'X',
      user: { id: 'user-2' },
    });
    change({ ...signedIn, connected: false, user: undefined });

    expect(emit).not.toHaveBeenCalled();
  });

  it('warns when a hook in the settings is not valid, and stays quiet otherwise', () => {
    settings.warn.mockClear();
    harness(signedIn);
    expect(settings.warn).not.toHaveBeenCalled();

    settings.hooks = [{ event: 'before-tool', command: 'guard' }, { event: 'nope' }];
    harness(signedIn);
    settings.hooks = undefined;

    expect(settings.warn).toHaveBeenCalledWith(expect.stringContaining('ignored 1 hooks'));
  });

  it('stops listening when disposed', () => {
    const { emit, change, disposables } = harness(signedIn);

    for (const disposable of disposables) disposable.dispose();
    change({ ...signedIn, routingMode: 'MANUAL_MODEL', selectedModel: 'OPENAI:one' });

    expect(emit).not.toHaveBeenCalled();
  });
});
