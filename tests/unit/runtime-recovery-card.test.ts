import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showWarningMessage: vi.fn() },
}));

import { RuntimeRecoveryLauncher } from '../../src/services/runtime-recovery-launcher';

import type { ExtensionState } from '../../src/core/extension-state';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';
import type { VscodeRuntimeStudio } from '../../src/services/vscode-runtime-studio';
import type { ChatViewProvider } from '../../src/webview/chat-view-provider';

const EVENT = { type: 'text', payload: {} };

function harness(recover: (input: RuntimeStudioInput) => Promise<boolean>) {
  const view = {
    keepRequest: vi.fn(),
    releaseRequest: vi.fn(),
    postCommandTurn: vi.fn(async () => undefined),
    postEvent: vi.fn(async () => undefined),
    postError: vi.fn(async () => undefined),
    postResult: vi.fn(async () => undefined),
  };
  const launcher = new RuntimeRecoveryLauncher(
    { snapshot: { connected: true } } as unknown as ExtensionState,
    { recover } as unknown as VscodeRuntimeStudio,
    { error: vi.fn(), info: vi.fn() } as never,
    () => view as unknown as ChatViewProvider,
  );
  return { launcher, view };
}

const emits =
  (count: number, end: () => Promise<boolean>) =>
  async (input: RuntimeStudioInput): Promise<boolean> => {
    for (let index = 0; index < count; index += 1) input.onEvent(EVENT as never);
    return end();
  };

describe('RuntimeRecoveryLauncher chat card', () => {
  it('posts one kept card for a resumed run that reports events', async () => {
    const { launcher, view } = harness(emits(2, () => Promise.resolve(false)));
    launcher.start();
    await vi.waitFor(() => {
      expect(view.postError).toHaveBeenCalledTimes(1);
    });
    expect(view.postCommandTurn).toHaveBeenCalledTimes(1);
    expect(view.keepRequest).toHaveBeenCalledWith(expect.stringContaining('runtime-recovery:'));
    expect(view.keepRequest).toHaveBeenCalledBefore(view.postCommandTurn);
    // The run is over, so the kept card must not come back on a later reload.
    await vi.waitFor(() => {
      expect(view.releaseRequest).toHaveBeenCalledWith(view.keepRequest.mock.calls[0]?.[0]);
    });
  });

  it('posts no card and settles nothing when no event arrives', async () => {
    const recover = vi.fn(() => Promise.resolve(false));
    const { launcher, view } = harness(recover);
    launcher.start();
    await vi.waitFor(() => {
      expect(recover).toHaveBeenCalled();
    });
    expect(view.postCommandTurn).not.toHaveBeenCalled();
    expect(view.postError).not.toHaveBeenCalled();
  });

  it('ends the card with an error when recovery throws after the first event', async () => {
    const { launcher, view } = harness(emits(1, () => Promise.reject(new Error('boom'))));
    launcher.start();
    await vi.waitFor(() => {
      expect(view.postError).toHaveBeenCalledWith(
        'The ClawAI run ended without reporting a result.',
        expect.stringContaining('runtime-recovery:'),
      );
    });
  });

  it.each(['resolves', 'rejects'])('marks the card stopped when aborted and it %s', async (how) => {
    let release = (): void => undefined;
    const gate = new Promise<boolean>((resolve, reject) => {
      release = () => {
        if (how === 'resolves') resolve(true);
        else reject(new Error('aborted'));
      };
    });
    const { launcher, view } = harness(emits(1, () => gate));
    launcher.start();
    launcher.dispose();
    release();
    await vi.waitFor(() => {
      expect(view.postEvent).toHaveBeenCalledWith(
        { type: 'STOPPED' },
        expect.stringContaining('runtime-recovery:'),
      );
    });
    expect(view.postError).not.toHaveBeenCalled();
    expect(view.postResult).not.toHaveBeenCalled();
  });
});
