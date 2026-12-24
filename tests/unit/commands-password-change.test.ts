import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  info: vi.fn((_message: string, ..._labels: string[]): Promise<string | undefined> =>
    Promise.resolve(undefined),
  ),
  error: vi.fn((_message: string) => Promise.resolve(undefined)),
  opened: vi.fn((_uri: unknown) => Promise.resolve(true)),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
  window: {
    showWarningMessage: vi.fn(() => Promise.resolve(undefined)),
    showInformationMessage: host.info,
    showErrorMessage: host.error,
  },
  commands: {
    registerCommand: (name: string, run: () => Promise<void>) => {
      host.commands.set(name, run);
      return { dispose: () => host.commands.delete(name) };
    },
    executeCommand: (name: string) => host.commands.get(name)?.() ?? Promise.resolve(),
  },
  workspace: { getConfiguration: () => ({ get: () => undefined, inspect: () => undefined }) },
  env: { openExternal: host.opened },
  Uri: { parse: (value: string) => value },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
}));

import { BackendRequestError, BackendSessionExpiredError } from '../../src/backend/backend-errors';
import { registerPasswordChange } from '../../src/services/features/password-change-feature';

const PAGE = 'https://claw-ai.co/settings/change-password';

interface Snapshot {
  connected: boolean;
  lastError?: string | undefined;
  user?: { mustChangePassword: boolean } | undefined;
}

function setup(snapshot: Snapshot = { connected: true }) {
  const renewSession = vi.fn((): Promise<void> => Promise.resolve());
  const coordinator = {
    connect: vi.fn((_url: string) => Promise.resolve()),
    initialize: vi.fn(() => Promise.resolve()),
  };
  registerPasswordChange({
    state: { snapshot, subscribe: () => () => undefined },
    coordinator,
    backend: () => ({ renewSession }),
    configuration: { read: () => ({ backendUrl: 'https://claw-ai.co' }) },
  } as never);
  return { renewSession, coordinator };
}

const changePassword = () => host.commands.get('clawAI.changePassword')?.();
const resume = () => host.commands.get('clawAI.resumeAfterPasswordChange')?.();

beforeEach(() => {
  vi.clearAllMocks();
  host.commands.clear();
  host.opened.mockResolvedValue(true);
});

describe('clawAI.changePassword', () => {
  it('opens the web app page, then waits for the person', async () => {
    setup();
    await changePassword();
    expect(host.opened).toHaveBeenCalledWith(PAGE);
    expect(host.info.mock.calls[0]?.[0]).toContain('then select Try again');
  });

  it('resumes the connection when the person selects Try again', async () => {
    const { renewSession } = setup();
    host.info.mockResolvedValueOnce('Try again');
    await changePassword();
    await vi.waitFor(() => {
      expect(renewSession).toHaveBeenCalledTimes(1);
    });
  });

  it('does not resume when the person dismisses the prompt', async () => {
    const { renewSession } = setup();
    await changePassword();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(renewSession).not.toHaveBeenCalled();
  });

  it('gives the address and asks nothing more when the browser will not open', async () => {
    setup();
    host.opened.mockResolvedValueOnce(false);
    await changePassword();
    expect(host.error.mock.calls[0]?.[0]).toContain(PAGE);
    expect(host.info).not.toHaveBeenCalled();
  });
});

describe('clawAI.resumeAfterPasswordChange', () => {
  it('renews the token, then initializes, and tells the person to send the request again', async () => {
    const order: string[] = [];
    const { renewSession, coordinator } = setup();
    renewSession.mockImplementation(async () => {
      order.push('renew');
    });
    coordinator.initialize.mockImplementation(async () => {
      order.push('initialize');
    });
    await resume();
    expect(order).toEqual(['renew', 'initialize']);
    expect(host.info.mock.calls[0]?.[0]).toContain('Your account is ready');
  });

  it('signs in again through the browser when the session was closed', async () => {
    const { renewSession, coordinator } = setup();
    renewSession.mockRejectedValueOnce(new BackendSessionExpiredError());
    await resume();
    expect(coordinator.connect).toHaveBeenCalledWith('https://claw-ai.co');
    expect(coordinator.initialize).not.toHaveBeenCalled();
  });

  it('treats a 401 on renew like a closed session', async () => {
    const { renewSession, coordinator } = setup();
    renewSession.mockRejectedValueOnce(new BackendRequestError('no', 401, false));
    await resume();
    expect(coordinator.connect).toHaveBeenCalledTimes(1);
  });

  it('shows another failure and does not claim the account is ready', async () => {
    const { renewSession, coordinator } = setup();
    renewSession.mockRejectedValueOnce(new Error('network down'));
    await resume();
    expect(host.error).toHaveBeenCalledTimes(1);
    expect(coordinator.initialize).not.toHaveBeenCalled();
    expect(host.info).not.toHaveBeenCalled();
  });

  it('stays quiet when the account is still flagged after reconnecting', async () => {
    setup({ connected: true, user: { mustChangePassword: true } });
    await resume();
    expect(host.info).not.toHaveBeenCalled();
    expect(host.error).not.toHaveBeenCalled();
  });

  it('stays quiet when still not connected', async () => {
    setup({ connected: false });
    await resume();
    expect(host.info).not.toHaveBeenCalled();
  });

  it('runs one resume for two quick calls', async () => {
    const { renewSession } = setup();
    await Promise.all([resume(), resume()]);
    expect(renewSession).toHaveBeenCalledTimes(1);
    await resume();
    expect(renewSession).toHaveBeenCalledTimes(2);
  });
});
