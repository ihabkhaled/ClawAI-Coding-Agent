import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  const state = {
    setting: undefined as unknown,
    workspaceSetting: undefined as unknown,
    trusted: true,
    telemetry: true,
    focused: true,
    commands: new Map<string, () => Promise<void>>(),
    configurationListeners: [] as ((event: unknown) => void)[],
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    open: vi.fn(async (options: unknown) => options),
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ConfigurationTarget: { Global: 1 },
  env: {
    get isTelemetryEnabled() {
      return editor.telemetry;
    },
    onDidChangeTelemetryEnabled: () => ({ dispose: () => undefined }),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: () => ({ globalValue: editor.setting, workspaceValue: editor.workspaceSetting }),
      update: async (_key: string, value: unknown) => {
        editor.setting = value;
      },
    }),
    onDidChangeConfiguration: (listener: (event: unknown) => void) => {
      editor.configurationListeners.push(listener);
      return { dispose: () => undefined };
    },
    onDidGrantWorkspaceTrust: () => ({ dispose: () => undefined }),
    openTextDocument: editor.open,
  },
  commands: {
    registerCommand: (id: string, handler: () => Promise<void>) => {
      editor.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
  window: {
    get state() {
      return { focused: editor.focused };
    },
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showErrorMessage: editor.error,
    showTextDocument: vi.fn(async () => undefined),
  },
}));

import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { registerDiagnosticReports } from '../../src/services/features/diagnostic-reports-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const TITLE = 'Send failure reports to ClawAI?';

function start(consent?: number) {
  const memory = new Map<string, unknown>([['clawAI.diagnosticReportsConsent', consent]]);
  const subscribe = vi.fn(() => () => undefined);
  const integrationRequest = vi.fn();
  const host = {
    context: {
      globalStorageUri: { fsPath: 'clawai-reports-test-folder-that-does-not-exist' },
      secrets: { get: vi.fn(async () => undefined), store: vi.fn(), delete: vi.fn() },
      globalState: {
        get: (key: string) => memory.get(key),
        update: async (key: string, value: unknown) => {
          memory.set(key, value);
        },
      },
    },
    state: { snapshot: { runtime: { runs: {} }, user: undefined, backendUrl: '' }, subscribe },
    logger: { info: vi.fn(), warn: vi.fn() },
    backend: () => ({
      integrationRequest,
      currentAccessToken: async () => 'session',
      authorizationUrl: (path: string) => `https://claw.example/app${path}`,
    }),
    studio: { router: { definitions: () => [] } },
  } as unknown as FeatureHost;
  // The server has the incident service: it answers the challenge.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ challenge: 'c'.repeat(43) }), { status: 200 })),
  );
  const disposables = registerDiagnosticReports(host);
  return {
    integrationRequest,
    memory,
    subscribe,
    stop: () => {
      for (const disposable of disposables) disposable.dispose();
    },
  };
}

async function run(command: string): Promise<void> {
  await editor.commands.get(command)?.();
}

beforeEach(() => {
  editor.setting = undefined;
  editor.workspaceSetting = undefined;
  editor.trusted = true;
  editor.telemetry = true;
  editor.focused = true;
  editor.commands.clear();
  editor.configurationListeners.length = 0;
  editor.info.mockReset();
  editor.warn.mockReset();
  editor.error.mockReset();
  editor.open.mockClear();
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('registerDiagnosticReports', () => {
  it('is off by default, and a repository cannot turn it on', () => {
    editor.workspaceSetting = true;
    const feature = start(1);

    expect(feature.subscribe).not.toHaveBeenCalled();
    expect(editor.info).not.toHaveBeenCalled();
    feature.stop();
  });

  it('does not take the setting alone, or an older consent, as a yes', () => {
    editor.setting = true;
    for (const consent of [undefined, 0]) {
      const feature = start(consent);
      expect(feature.subscribe).not.toHaveBeenCalled();
      feature.stop();
    }
  });

  it('starts after the consent screen is accepted, which says what is never sent', async () => {
    const feature = start();
    editor.info.mockResolvedValueOnce('Turn on');

    await run('clawAI.diagnosticReportsToggle');

    expect(editor.info.mock.calls[0]?.[0]).toBe(TITLE);
    const { detail, modal } = editor.info.mock.calls[0]?.[1] as { detail: string; modal: boolean };
    expect(modal).toBe(true);
    expect(detail).toContain('Never sent: your code, prompts, answers, file names or paths');
    expect(editor.setting).toBe(true);
    expect(feature.memory.get('clawAI.diagnosticReportsConsent')).toBe(1);
    expect(feature.subscribe).toHaveBeenCalledTimes(1);
    feature.stop();
  });

  it('treats a closed consent screen as no', async () => {
    const feature = start();
    editor.info.mockResolvedValueOnce(undefined);

    await run('clawAI.diagnosticReportsToggle');

    expect(editor.setting).toBeUndefined();
    expect(feature.subscribe).not.toHaveBeenCalled();
    feature.stop();
  });

  it('shows the example without turning anything on', async () => {
    const feature = start();
    editor.info.mockResolvedValueOnce('Show an example');

    await run('clawAI.diagnosticReportsToggle');

    const { content } = editor.open.mock.calls[0]?.[0] as { content: string };
    expect(JSON.parse(content)).toMatchObject({ schema_version: 1 });
    expect(feature.subscribe).not.toHaveBeenCalled();
    feature.stop();
  });

  it('asks when the setting is switched on by hand, in the focused window only', async () => {
    const feature = start();
    editor.setting = true;
    const changed = { affectsConfiguration: (key: string) => key === 'clawAI.diagnosticReports' };

    editor.focused = false;
    for (const listener of editor.configurationListeners) listener(changed);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(editor.info).not.toHaveBeenCalled();

    editor.focused = true;
    for (const listener of editor.configurationListeners) listener(changed);
    await vi.waitFor(() => {
      expect(editor.info.mock.calls[0]?.[0]).toBe(TITLE);
    });
    await vi.waitFor(() => {
      expect(editor.setting).toBe(false);
    });
    feature.stop();
  });

  it.each([
    [
      'zero data retention',
      (): void => {
        zeroRetentionPosture.set({ active: true, source: 'setting' });
      },
    ],
    [
      'editor telemetry off',
      (): void => {
        editor.telemetry = false;
      },
    ],
    [
      'an untrusted folder',
      (): void => {
        editor.trusted = false;
      },
    ],
  ])('watches nothing under %s', (_name, forbid) => {
    editor.setting = true;
    forbid();
    const feature = start(1);

    expect(feature.subscribe).not.toHaveBeenCalled();
    feature.stop();
  });

  it('turns off and withdraws the consent', async () => {
    editor.setting = true;
    const feature = start(1);
    editor.info.mockResolvedValueOnce('Turn off');

    await run('clawAI.diagnosticReportsToggle');

    expect(editor.setting).toBe(false);
    expect(feature.memory.get('clawAI.diagnosticReportsConsent')).toBeUndefined();
    feature.stop();
  });

  it('shows what was sent, and says so when there is nothing', async () => {
    const feature = start();
    feature.integrationRequest
      .mockResolvedValueOnce({ items: [{ eventId: 'a' }], nextCursor: null })
      .mockResolvedValueOnce({ items: [], nextCursor: null });

    await run('clawAI.diagnosticReportsSent');
    expect((editor.open.mock.calls[0]?.[0] as { content: string }).content).toContain('eventId');

    await run('clawAI.diagnosticReportsSent');
    expect(editor.info).toHaveBeenCalledWith('ClawAI holds no failure reports from you.');
    feature.stop();
  });

  it('deletes only after a confirmation and never claims a failed delete worked', async () => {
    const feature = start();
    editor.warn.mockResolvedValueOnce(undefined);
    await run('clawAI.diagnosticReportsDelete');
    expect(feature.integrationRequest).not.toHaveBeenCalled();

    editor.warn.mockResolvedValue('Delete');
    feature.integrationRequest.mockRejectedValueOnce(new Error('offline'));
    await run('clawAI.diagnosticReportsDelete');
    expect(editor.error).toHaveBeenCalledWith('Your failure reports could not be deleted: offline');
    expect(editor.info).not.toHaveBeenCalled();

    feature.integrationRequest.mockResolvedValueOnce({ deletedEvents: 3 });
    await run('clawAI.diagnosticReportsDelete');
    expect(editor.info).toHaveBeenCalledWith('Failure reports deleted from ClawAI: 3');
    feature.stop();
  });
});
