import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(
  (): { user: Record<string, unknown>; repository: Record<string, unknown> } => ({
    user: {},
    repository: {},
  }),
);
const state = vi.hoisted(() => ({
  telemetry: true,
  trusted: true,
  service: undefined as Record<string, unknown> | undefined,
}));
const fetchTools = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  ConfigurationTarget: { Global: 1 },
  Uri: { parse: vi.fn() },
  env: {
    get isTelemetryEnabled() {
      return state.telemetry;
    },
    onDidChangeTelemetryEnabled: () => ({ dispose: vi.fn() }),
  },
  window: { state: { focused: false } },
  commands: { registerCommand: () => ({ dispose: vi.fn() }) },
  workspace: {
    get isTrusted() {
      return state.trusted;
    },
    onDidChangeConfiguration: () => ({ dispose: vi.fn() }),
    onDidGrantWorkspaceTrust: () => ({ dispose: vi.fn() }),
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: settings.user[key],
        workspaceValue: settings.repository[key],
      }),
    }),
  },
}));
vi.mock('../../src/backend/clawai-connections-client', () => ({
  fetchAgentTools: fetchTools,
  invokeAgentTool: vi.fn(),
  decideAgentConsent: vi.fn(),
}));
vi.mock('../../src/backend/incident-client', () => ({
  IncidentClient: class IncidentClient {
    available = vi.fn();
  },
}));
vi.mock('../../src/infrastructure/diagnostic-report-queue-file', () => ({
  DiagnosticReportQueueFile: class DiagnosticReportQueueFile {
    path = '';
  },
}));
vi.mock('../../src/infrastructure/installation-key', () => ({
  InstallationKeyStore: class InstallationKeyStore {
    ready = true;
  },
  installationScope: () => 'scope',
}));
vi.mock('../../src/core/zero-retention-posture', () => ({
  zeroRetentionPosture: { active: () => false, subscribe: () => () => undefined },
}));
vi.mock('../../src/services/diagnostic-report-service', () => ({
  DiagnosticReportService: class DiagnosticReportService {
    constructor(dependencies: Record<string, unknown>) {
      state.service = dependencies;
    }
    refresh = vi.fn();
    dispose = vi.fn();
  },
}));

import { DIAGNOSTIC_CONSENT_VERSION } from '../../src/core/diagnostic-report-event.constants';
import { createClawAiConnections } from '../../src/services/clawai-connections-vscode';
import { DIAGNOSTIC_CONSENT_KEY } from '../../src/services/diagnostic-report-service.constants';
import { registerDiagnosticReports } from '../../src/services/features/diagnostic-reports-feature';

beforeEach(() => {
  settings.user = {};
  settings.repository = {};
  state.telemetry = true;
  state.trusted = true;
  state.service = undefined;
  fetchTools.mockReset();
  fetchTools.mockResolvedValue({ sources: [] });
});

describe('clawAI.connections.useClawAiAccount', () => {
  function connections() {
    const host = {
      backend: () => ({ integrationRequest: vi.fn() }),
      configuration: { read: () => ({ backendUrl: 'https://api.example.test' }) },
    };
    return createClawAiConnections(host as never, vi.fn());
  }

  it('does not ask the server and adds no server while the setting is off', async () => {
    const result = await connections().pluginConfig();
    expect(fetchTools).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('clawai-');
  });

  it('ignores a repository value and a non-boolean user value', async () => {
    settings.repository['connections.useClawAiAccount'] = true;
    settings.user['connections.useClawAiAccount'] = 'true';
    await connections().pluginConfig();
    expect(fetchTools).not.toHaveBeenCalled();
  });

  it('asks the server for the user tools once the user turns it on', async () => {
    settings.user['connections.useClawAiAccount'] = true;
    await connections().pluginConfig();
    expect(fetchTools).toHaveBeenCalledTimes(1);
  });
});

describe('clawAI.diagnosticReports', () => {
  function dependencies(consent: unknown) {
    const globalState = {
      get: (key: string) => (key === DIAGNOSTIC_CONSENT_KEY ? consent : undefined),
      update: vi.fn(),
    };
    registerDiagnosticReports({
      backend: vi.fn(),
      state: { snapshot: { backendUrl: 'https://x.test', user: { id: 'u1' } } },
      studio: { router: { definitions: vi.fn() } },
      context: { globalState, globalStorageUri: { fsPath: 'x' }, secrets: {} },
      logger: { warn: vi.fn() },
    } as never);
    return state.service as { consented: () => boolean; allowed: () => boolean };
  }

  it('needs the setting and the current consent version together', () => {
    expect(dependencies(DIAGNOSTIC_CONSENT_VERSION).consented()).toBe(false);
    settings.user.diagnosticReports = true;
    expect(dependencies(undefined).consented()).toBe(false);
    expect(dependencies(DIAGNOSTIC_CONSENT_VERSION + 1).consented()).toBe(false);
    expect(dependencies(DIAGNOSTIC_CONSENT_VERSION).consented()).toBe(true);
  });

  it('ignores a repository setting and a non-boolean value', () => {
    settings.repository.diagnosticReports = true;
    expect(dependencies(DIAGNOSTIC_CONSENT_VERSION).consented()).toBe(false);
    settings.user.diagnosticReports = 'true';
    expect(dependencies(DIAGNOSTIC_CONSENT_VERSION).consented()).toBe(false);
  });

  it('sends only when telemetry is on and the workspace is trusted', () => {
    const service = dependencies(DIAGNOSTIC_CONSENT_VERSION);
    expect(service.allowed()).toBe(true);
    state.telemetry = false;
    expect(service.allowed()).toBe(false);
    state.telemetry = true;
    state.trusted = false;
    expect(service.allowed()).toBe(false);
  });
});
