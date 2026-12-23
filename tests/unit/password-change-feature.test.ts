import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  warning: vi.fn((_message: string, ..._labels: string[]): Promise<string | undefined> =>
    Promise.resolve(undefined),
  ),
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
    showWarningMessage: host.warning,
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
  // No settings written: the web app is ClawAI Cloud.
  workspace: { getConfiguration: () => ({ get: () => undefined, inspect: () => undefined }) },
  env: { openExternal: host.opened },
  Uri: { parse: (value: string) => value },
  StatusBarAlignment: { Right: 2 },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
}));

import {
  agentOperationErrorMessage,
  connectionOperationErrorMessage,
  passwordChangeMessage,
} from '../../src/backend/backend-error-message';
import { BackendRequestError, BackendSessionExpiredError } from '../../src/backend/backend-errors';
import { throwBackendResponseError } from '../../src/backend/backend-response';
import { withFailureNotice, withLimitNotice } from '../../src/services/command-failure-notice';
import { registerPasswordChange } from '../../src/services/features/password-change-feature';
import { passwordChangeLink } from '../../src/services/password-change-notice';
import {
  OPEN_PASSWORD_CHANGE_COMMAND,
  RESUME_AFTER_PASSWORD_CHANGE_COMMAND,
} from '../../src/services/password-change-notice.constants';
import { localizedFailure } from '../../src/services/runtime-failure-wording';

const CODE = 'PASSWORD_CHANGE_REQUIRED';
const PAGE = 'https://claw-ai.co/settings/change-password';

interface Snapshot {
  connected: boolean;
  lastError?: string | undefined;
  user?: { mustChangePassword: boolean } | undefined;
}

const refused = (): BackendRequestError =>
  new BackendRequestError('refused', 403, false, { refusalCode: CODE });

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function setup(snapshot: Snapshot = { connected: true }) {
  let listener: (value: Snapshot) => void = () => undefined;
  const state = {
    snapshot,
    subscribe: (next: (value: Snapshot) => void) => {
      listener = next;
      next(state.snapshot);
      return () => {
        listener = () => undefined;
      };
    },
  };
  const update = (patch: Partial<Snapshot>): void => {
    state.snapshot = { ...state.snapshot, ...patch };
    listener(state.snapshot);
  };
  const renewSession = vi.fn(() => Promise.resolve());
  const coordinator = {
    connect: vi.fn((_url: string) => Promise.resolve()),
    initialize: vi.fn(() => Promise.resolve()),
  };
  const disposables = registerPasswordChange({
    state,
    coordinator,
    backend: () => ({ renewSession }),
    configuration: { read: () => ({ backendUrl: 'https://claw-ai.co' }) },
  } as never);
  const resume = async (): Promise<void> => {
    await host.commands.get(RESUME_AFTER_PASSWORD_CHANGE_COMMAND)?.();
  };
  return { update, renewSession, coordinator, disposables, resume };
}

beforeEach(() => {
  vi.clearAllMocks();
  host.commands.clear();
});

describe('the refusal in the backend client', () => {
  it('keeps its code, is never retryable and is worded plainly in both paths', async () => {
    const body = JSON.stringify({ message: 'Change it', code: CODE, errorCode: CODE });
    const error: unknown = await throwBackendResponseError({
      response: new Response(body, { status: 403 }),
      release: () => undefined,
      signal: new AbortController().signal,
    }).catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ status: 403, retryable: false, refusalCode: CODE });
    expect(agentOperationErrorMessage(error)).toBe(passwordChangeMessage());
    expect(connectionOperationErrorMessage(error)).toBe(passwordChangeMessage());
    expect(localizedFailure(CODE, 'x')).toBe(passwordChangeMessage());
  });
});

describe('the notice', () => {
  it('appears once when a run is refused, and again for a later refusal', async () => {
    const { update } = setup();

    update({ lastError: passwordChangeMessage() });
    update({ lastError: passwordChangeMessage() });
    await flush();
    expect(host.warning).toHaveBeenCalledTimes(1);

    update({ lastError: undefined });
    update({ lastError: passwordChangeMessage() });
    await flush();
    expect(host.warning).toHaveBeenCalledTimes(2);
  });

  it('appears when the signed-in profile is flagged', async () => {
    const { update } = setup();

    update({ user: { mustChangePassword: true } });
    await flush();

    expect(host.warning).toHaveBeenCalledTimes(1);
  });

  it('stays away for another error, and after it is disposed', async () => {
    const { update, disposables } = setup();

    update({ lastError: 'something else' });
    for (const entry of disposables) entry.dispose();
    update({ lastError: passwordChangeMessage() });
    await flush();

    expect(host.warning).not.toHaveBeenCalled();
  });

  it('replaces the error toast of a refused command', async () => {
    await withFailureNotice(() => Promise.reject(refused()));
    await flush();
    await withLimitNotice(() => Promise.reject(refused()));
    await flush();

    expect(host.warning).toHaveBeenCalledTimes(2);
    expect(host.error).not.toHaveBeenCalled();
  });

  it('opens the page, then carries on when the person selects Try again', async () => {
    const { update, renewSession } = setup();
    host.warning.mockResolvedValueOnce('Change password');
    host.info.mockResolvedValueOnce('Try again');

    update({ lastError: passwordChangeMessage() });
    update({ lastError: undefined });
    await flush();

    expect(host.opened).toHaveBeenCalledWith(PAGE);
    expect(renewSession).toHaveBeenCalledTimes(1);
  });

  it('gives the address when the browser does not open', async () => {
    setup();
    host.opened.mockResolvedValueOnce(false);

    await host.commands.get(OPEN_PASSWORD_CHANGE_COMMAND)?.();

    expect(host.error.mock.calls[0]?.[0]).toContain(PAGE);
    expect(host.info).not.toHaveBeenCalled();
  });
});

describe('carrying on after the change', () => {
  it('renews the token, restores the connection and says so', async () => {
    const { coordinator, renewSession, resume } = setup();

    await resume();

    expect(renewSession).toHaveBeenCalledTimes(1);
    expect(coordinator.initialize).toHaveBeenCalledTimes(1);
    expect(coordinator.connect).not.toHaveBeenCalled();
    expect(host.info.mock.calls[0]?.[0]).toContain('Your account is ready');
  });

  it.each<[string, Error]>([
    ['expired', new BackendSessionExpiredError()],
    ['missing', new BackendRequestError('Connect to ClawAI to continue.', 401, false)],
  ])('signs in again when the session is %s', async (_label, error) => {
    const { coordinator, renewSession, resume } = setup();
    renewSession.mockRejectedValueOnce(error);

    await resume();

    expect(coordinator.connect).toHaveBeenCalledWith('https://claw-ai.co');
    expect(coordinator.initialize).not.toHaveBeenCalled();
  });

  it('asks again when the password was not changed, and claims nothing', async () => {
    const { renewSession, resume } = setup();
    renewSession.mockRejectedValueOnce(refused());

    await resume();
    await flush();

    expect(host.warning).toHaveBeenCalledTimes(1);
    expect(host.info).not.toHaveBeenCalled();
  });

  it.each<[string, Snapshot]>([
    ['still flagged', { connected: true, user: { mustChangePassword: true } }],
    ['signed out', { connected: false }],
  ])('does not claim success while the account is %s', async (_label, snapshot) => {
    await setup(snapshot).resume();
    await flush();

    expect(host.info).not.toHaveBeenCalled();
  });

  it('shows any other failure', async () => {
    const { renewSession, resume } = setup();
    renewSession.mockRejectedValueOnce(new Error('offline'));

    await resume();

    expect(host.error).toHaveBeenCalledWith('offline');
  });

  it('runs one attempt at a time', async () => {
    const { renewSession, resume } = setup();

    await Promise.all([resume(), resume()]);

    expect(renewSession).toHaveBeenCalledTimes(1);
  });
});

describe('the chat participant link', () => {
  it('points at the page for this refusal only, and never at an unsafe address', () => {
    expect(passwordChangeLink(refused(), 'https://claw.test')).toBe(
      '[Change password](https://claw.test/settings/change-password)',
    );
    expect(passwordChangeLink(new Error('x'), 'https://claw.test')).toBeUndefined();
    expect(passwordChangeLink(refused(), 'data:text/html,x')).toBeUndefined();
  });
});
