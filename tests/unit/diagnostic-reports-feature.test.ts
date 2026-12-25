import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

import { runStepOf } from '../../src/core/diagnostic-report-context';
import { localRunEndings } from '../../src/core/diagnostic-report-local-endings';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { registerDiagnosticReports } from '../../src/services/features/diagnostic-reports-feature';

import type { RuntimeRunSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import type { FeatureHost } from '../../src/services/feature-host.types';

const TITLE = 'Send failure reports to ClawAI?';

function memorySecrets() {
  const values = new Map<string, string>();
  return {
    get: async (key: string) => values.get(key),
    store: async (key: string, value: string) => {
      values.set(key, value);
    },
    delete: async (key: string) => {
      values.delete(key);
    },
  };
}

function start(consent?: number, options: { storage?: string; userId?: string } = {}) {
  const memory = new Map<string, unknown>([['clawAI.diagnosticReportsConsent', consent]]);
  const subscribe = vi.fn(() => () => undefined);
  const integrationRequest = vi.fn();
  const host = {
    context: {
      globalStorageUri: {
        fsPath: options.storage ?? 'clawai-reports-test-folder-that-does-not-exist',
      },
      secrets: memorySecrets(),
      globalState: {
        get: (key: string) => memory.get(key),
        update: async (key: string, value: unknown) => {
          memory.set(key, value);
        },
      },
    },
    state: {
      snapshot: {
        runtime: { runs: {} },
        user: options.userId === undefined ? undefined : { id: options.userId },
        backendUrl: '',
      },
      subscribe,
    },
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
    const feature = start(2);

    expect(feature.subscribe).not.toHaveBeenCalled();
    expect(editor.info).not.toHaveBeenCalled();
    feature.stop();
  });

  it('does not take the setting alone, or an older consent, as a yes', () => {
    editor.setting = true;
    for (const consent of [undefined, 0, 1]) {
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
    expect(detail).toContain('New in this version');
    expect(detail).toContain('function names with line numbers');
    expect(editor.setting).toBe(true);
    expect(feature.memory.get('clawAI.diagnosticReportsConsent')).toBe(2);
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
    const feature = start(2);

    expect(feature.subscribe).not.toHaveBeenCalled();
    feature.stop();
  });

  it('turns off and withdraws the consent', async () => {
    editor.setting = true;
    const feature = start(2);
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

const PRIVATE_WORDS = 'private-plan-wording';

/** A real error with a real stack through our own code, and words that must stay here. */
function failureWithPrivateText(): unknown {
  const run = {
    get timeline(): never {
      throw new TypeError(`${PRIVATE_WORDS} in ${join(tmpdir(), 'their-notes.txt')}`);
    },
  } as unknown as RuntimeRunSnapshot;
  try {
    return runStepOf(run);
  } catch (error: unknown) {
    return error;
  }
}

describe('what leaves the machine, from a failed run to the request body', () => {
  it('sends nothing on an older consent, then only fixed words and own frames', async () => {
    const storage = await mkdtemp(join(tmpdir(), 'clawai-reports-'));
    const requests: { url: string; body: string }[] = [];
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    editor.setting = true;
    const feature = start(1, { storage, userId: 'account-one' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: unknown, init?: { body?: unknown }) => {
        const target = String(url);
        requests.push({ url: target, body: typeof init?.body === 'string' ? init.body : '' });
        if (target.endsWith('/challenge')) return Response.json({ challenge: 'c'.repeat(43) });
        if (target.endsWith('/events')) return Response.json({ accepted: 1, duplicates: 0 });
        return Response.json({ id: 'k'.repeat(24) });
      }),
    );
    try {
      localRunEndings.publish({
        kind: 'thrown',
        runId: undefined,
        error: failureWithPrivateText(),
      });
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(requests).toEqual([]);
      expect(existsSync(join(storage, 'diagnostic-reports'))).toBe(false);

      editor.info.mockResolvedValueOnce('Turn on');
      await run('clawAI.diagnosticReportsToggle');
      localRunEndings.publish({
        kind: 'thrown',
        runId: undefined,
        error: failureWithPrivateText(),
      });
      await vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        expect(requests.some(({ url }) => url.endsWith('/events'))).toBe(true);
      });

      const sent = requests.find(({ url }) => url.endsWith('/events'))?.body ?? '';
      const { events } = JSON.parse(sent) as {
        events: { message?: string; log_tail?: string; consent_category?: string }[];
      };
      expect(events).toHaveLength(1);
      expect(events[0]?.message).toBe('class=TypeError step=start');
      expect(events[0]?.log_tail).toMatch(/^at (?:Module\.)?runStepOf \d+:\d+$/u);
      expect(events[0]?.consent_category).toBe('DIAGNOSTICS_WITH_LOG_TAIL');
      const everything = requests.map(({ body }) => body).join('\n');
      for (const secret of [
        PRIVATE_WORDS,
        'their-notes',
        'clawai-reports-',
        'diagnostic-report-',
      ]) {
        expect(everything).not.toContain(secret);
      }
    } finally {
      feature.stop();
      vi.useRealTimers();
      await rm(storage, { recursive: true, force: true });
    }
  });
});
