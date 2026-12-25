import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { buildDiagnosticEvent } from '../../src/core/diagnostic-report-event';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { DiagnosticReportQueueFile } from '../../src/infrastructure/diagnostic-report-queue-file';
import { installationScope } from '../../src/infrastructure/installation-key';
import { registerDiagnosticReports } from '../../src/services/features/diagnostic-reports-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const storage = mkdtempSync(join(tmpdir(), 'clawai-preview-'));

function start(signedIn: boolean) {
  const memory = new Map<string, unknown>([['clawAI.diagnosticReportsConsent', 2]]);
  const host = {
    context: {
      globalStorageUri: { fsPath: storage },
      secrets: { get: vi.fn(async () => undefined), store: vi.fn(), delete: vi.fn() },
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
        user: signedIn ? { id: 'user-1' } : undefined,
        backendUrl: 'https://claw.example',
      },
      subscribe: () => () => undefined,
    },
    logger: { info: vi.fn(), warn: vi.fn() },
    backend: () => ({}),
    studio: { router: { definitions: () => [] } },
  } as unknown as FeatureHost;
  const disposables = registerDiagnosticReports(host);
  return () => {
    for (const disposable of disposables) disposable.dispose();
  };
}

const preview = async (): Promise<void> =>
  editor.commands.get('clawAI.diagnosticReportsPreview')?.();
const opened = (): { content: string; language: string } =>
  editor.open.mock.calls[0]?.[0] as { content: string; language: string };

beforeEach(() => {
  editor.setting = undefined;
  editor.trusted = true;
  editor.telemetry = true;
  editor.commands.clear();
  editor.info.mockReset();
  editor.open.mockClear();
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

afterAll(() => {
  rmSync(storage, { recursive: true, force: true });
});

describe("command 'clawAI.diagnosticReportsPreview'", () => {
  it('shows a labelled example as JSON when signed out', async () => {
    const stop = start(false);
    await preview();
    expect(opened().language).toBe('json');
    expect(JSON.parse(opened().content)).toMatchObject({ schema_version: 1 });
    expect(editor.info).toHaveBeenCalledWith(
      'Nothing is waiting to be sent. This example shows what a report looks like.',
    );
    stop();
  });

  it('shows an example when reports are off, even if signed in', async () => {
    const stop = start(true);
    await preview();
    expect(editor.info.mock.calls[0]?.[0]).toMatch(/^Nothing is waiting/u);
    stop();
  });

  it('shows the exact waiting report, not the example, when one is queued', async () => {
    editor.setting = true;
    const scope = installationScope('https://claw.example', 'user-1');
    const event = buildDiagnosticEvent(
      {
        kind: 'failure',
        failure: {
          kind: 'tool-arguments-invalid',
          code: 'TOOL_ARGUMENTS_INVALID',
          toolName: 'workspace.waiting-tool',
          attempt: 2,
          retryable: false,
          text: { message: 'class=Other step=tool-admission' },
        },
      },
      {
        extensionVersion: '1.0.0',
        platform: 'win32',
        observedAt: new Date().toISOString(),
        eventId: randomUUID(),
        sequence: 0,
      },
    );
    if (event === undefined) throw new Error('event not built');
    await new DiagnosticReportQueueFile(join(storage, 'diagnostic-reports')).add(scope, event);
    const stop = start(true);
    await preview();
    stop();
    expect(opened().content).toContain('workspace.waiting-tool');
    expect(editor.info).toHaveBeenCalledWith(
      'These reports are waiting. This is exactly what will be sent next.',
    );
  });
});
