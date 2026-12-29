import { setImmediate as settleTasks } from 'node:timers/promises';

import { describe, expect, it, vi } from 'vitest';

const { showWarningMessage } = vi.hoisted(() => ({
  showWarningMessage: vi.fn(async (_message: string) => undefined),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => `translated:${message}` },
  window: { showWarningMessage },
}));

import { RuntimeRecoveryLauncher } from '../../src/services/runtime-recovery-launcher';

import type { ExtensionState } from '../../src/core/extension-state';
import type { OutputLogger } from '../../src/infrastructure/output-logger';
import type { VscodeRuntimeStudio } from '../../src/services/vscode-runtime-studio';
import type { ChatViewProvider } from '../../src/webview/chat-view-provider';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((accept, decline) => {
    resolve = accept;
    reject = decline;
  });
  return { promise, reject, resolve };
}

function launcher(connected: boolean, recover: ReturnType<typeof vi.fn>) {
  const error = vi.fn();
  const instance = new RuntimeRecoveryLauncher(
    { snapshot: { connected } } as unknown as ExtensionState,
    { recover } as Pick<VscodeRuntimeStudio, 'recover'> as VscodeRuntimeStudio,
    { error } as Pick<OutputLogger, 'error'> as OutputLogger,
    () => null as ChatViewProvider | null,
  );
  return { error, instance };
}

describe('RuntimeRecoveryLauncher', () => {
  it('skips recovery while disconnected', () => {
    const recover = vi.fn();
    launcher(false, recover).instance.start();
    expect(recover).not.toHaveBeenCalled();
  });

  it('runs one recovery at a time and permits a later retry', async () => {
    const first = deferred<boolean>();
    const recover = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(false);
    const { instance } = launcher(true, recover);
    instance.start();
    instance.start();
    expect(recover).toHaveBeenCalledTimes(1);
    first.resolve(false);
    await first.promise;
    await vi.waitFor(() => {
      expect(recover).toHaveBeenCalledTimes(1);
    });
    await settleTasks();
    instance.start();
    expect(recover).toHaveBeenCalledTimes(2);
  });

  it('shows a translated warning when a tool call was interrupted, even with no panel open', () => {
    const recover = vi.fn().mockReturnValue(new Promise<boolean>(() => undefined));
    launcher(true, recover).instance.start();
    expect(showWarningMessage).not.toHaveBeenCalled();
    const input = recover.mock.calls[0]?.[0] as { onToolCallInterrupted: () => void };
    input.onToolCallInterrupted();
    expect(showWarningMessage).toHaveBeenCalledOnce();
    expect(showWarningMessage.mock.calls[0]?.[0]).toMatch(
      /^translated:A ClawAI tool call was interrupted/u,
    );
  });

  it('logs recovery failure unless disposal aborted it', async () => {
    const failed = deferred<boolean>();
    const active = deferred<boolean>();
    const recover = vi.fn().mockReturnValueOnce(failed.promise).mockReturnValueOnce(active.promise);
    const { error, instance } = launcher(true, recover);
    instance.start();
    failed.reject(new Error('failed'));
    await expect(failed.promise).rejects.toThrow('failed');
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledOnce();
    });
    instance.start();
    const signal = recover.mock.calls[1]?.[0].signal as AbortSignal;
    instance.dispose();
    expect(signal.aborted).toBe(true);
    active.reject(new Error('aborted'));
    await expect(active.promise).rejects.toThrow('aborted');
    await Promise.resolve();
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('Stop on a resumed run', () => {
  it('aborts the recovery only for its own request', () => {
    const recover = vi.fn().mockReturnValue(new Promise<boolean>(() => undefined));
    const { instance } = launcher(true, recover);
    expect(instance.cancel('anything')).toBe(false);
    instance.start();
    const input = recover.mock.calls[0]?.[0] as { requestId: string; signal: AbortSignal };
    expect(instance.cancel('another-request')).toBe(false);
    expect(input.signal.aborted).toBe(false);
    expect(instance.cancel(input.requestId)).toBe(true);
    expect(input.signal.aborted).toBe(true);
  });
});
