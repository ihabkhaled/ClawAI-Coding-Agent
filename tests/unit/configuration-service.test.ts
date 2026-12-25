import { beforeEach, describe, expect, it, vi } from 'vitest';

const vscodeConfiguration = vi.hoisted(() => {
  const values = new Map<string, unknown>();
  const updates: string[] = [];
  return {
    updates,
    values,
    configuration: {
      get: (key: string): unknown => values.get(key),
      inspect: vi.fn(),
      update: vi.fn(async (key: string, value: unknown) => {
        updates.push(`${key}:${String(value)}`);
        values.set(key, value);
      }),
    },
  };
});

vi.mock('vscode', () => ({
  ConfigurationTarget: {
    Global: 1,
    Workspace: 2,
  },
  l10n: {
    t: (message: string) => message,
  },
  window: {
    showInputBox: vi.fn(),
  },
  workspace: {
    getConfiguration: () => vscodeConfiguration.configuration,
  },
}));

import {
  ConfigurationService,
  usePermissionChoiceStore,
} from '../../src/services/configuration-service';

describe('ConfigurationService model selection', () => {
  beforeEach(() => {
    vscodeConfiguration.updates.length = 0;
    vscodeConfiguration.values.clear();
    vi.clearAllMocks();
  });

  it('stores the selected model before exposing MANUAL_MODEL routing to observers', async () => {
    await new ConfigurationService().selectManual('OLLAMA:qwen3:coder');

    expect(vscodeConfiguration.updates).toEqual([
      'selectedModel:OLLAMA:qwen3:coder',
      'routingMode:MANUAL_MODEL',
    ]);
  });

  it('counts a pick the moment it is made, before the settings are written', async () => {
    const service = new ConfigurationService();

    const picked = service.selectManual('OLLAMA:qwen3:coder');

    expect(service.read()).toMatchObject({
      routingMode: 'MANUAL_MODEL',
      selectedModel: 'OLLAMA:qwen3:coder',
    });
    await picked;
    const automatic = service.selectRoutingMode('AUTO');
    expect(service.read()).toMatchObject({ routingMode: 'AUTO', selectedModel: '' });
    await automatic;
  });

  it('normalizes a legacy MANUAL workspace value when reading configuration', () => {
    vscodeConfiguration.values.set('routingMode', 'MANUAL');
    vscodeConfiguration.values.set('selectedModel', 'OLLAMA:qwen3:coder');

    expect(new ConfigurationService().read()).toMatchObject({
      routingMode: 'MANUAL_MODEL',
      selectedModel: 'OLLAMA:qwen3:coder',
    });
  });

  it('defaults suppressLimitRefusals to false, and reads a boolean true', () => {
    expect(new ConfigurationService().suppressLimitRefusals()).toBe(false);

    vscodeConfiguration.values.set('notifications.suppressLimitRefusals', true);
    expect(new ConfigurationService().suppressLimitRefusals()).toBe(true);
  });

  it('treats a malformed suppressLimitRefusals value as false', () => {
    vscodeConfiguration.values.set('notifications.suppressLimitRefusals', 'yes');
    expect(new ConfigurationService().suppressLimitRefusals()).toBe(false);
  });

  it('switches to AUTO before clearing the old manual model', async () => {
    await new ConfigurationService().selectAuto();

    expect(vscodeConfiguration.updates).toEqual(['routingMode:AUTO', 'selectedModel:']);
  });

  it('persists the canonical autonomous mode after a legacy full-access choice is approved', async () => {
    const service = new ConfigurationService();

    usePermissionChoiceStore({
      get: () => vscodeConfiguration.values.get('choice'),
      update: async (_key, value) => {
        vscodeConfiguration.updates.push(`choice:${String(value)}`);
        vscodeConfiguration.values.set('choice', value);
      },
    });
    await service.selectAgentMode('PLAN');
    await expect(service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(true);
    expect(vscodeConfiguration.updates).toEqual([
      'choice:PLAN',
      'agentMode:PLAN',
      'choice:AUTONOMOUS_SCOPED',
    ]);
    usePermissionChoiceStore(undefined);
  });

  it('persists a normalized backend URL supplied by the in-extension connection gateway', async () => {
    await expect(
      new ConfigurationService().saveBackendUrl('https://claw.local/api/v1/'),
    ).resolves.toBe('https://claw.local');

    expect(vscodeConfiguration.updates).toEqual(['backendUrl:https://claw.local']);
  });

  it('uses the ClawAI Cloud origin as the first-run default', () => {
    expect(new ConfigurationService().read()).toMatchObject({
      backendEnvironment: 'CLOUD',
      backendUrl: 'https://claw-ai.co',
      frontendEnvironment: 'CLOUD',
      frontendUrl: 'https://claw-ai.co',
    });
  });

  it('persists custom backend and frontend connection profiles before exposing them', async () => {
    await new ConfigurationService().saveConnectionProfile({
      backendEnvironment: 'CUSTOM',
      backendCustomUrl: 'https://api.example.com/',
      frontendEnvironment: 'CUSTOM',
      frontendCustomUrl: 'https://app.example.com/',
    });

    expect(vscodeConfiguration.updates).toEqual([
      'backendCustomUrl:https://api.example.com',
      'frontendCustomUrl:https://app.example.com',
      'backendEnvironment:CUSTOM',
      'frontendEnvironment:CUSTOM',
      'backendUrl:https://api.example.com',
    ]);
    expect(new ConfigurationService().read()).toMatchObject({
      backendEnvironment: 'CUSTOM',
      backendUrl: 'https://api.example.com',
      frontendEnvironment: 'CUSTOM',
      frontendUrl: 'https://app.example.com',
    });
  });

  it('keeps custom URLs available when switching back to local without exposing an invalid intermediate state', async () => {
    vscodeConfiguration.values.set('backendCustomUrl', 'https://api.example.com');
    vscodeConfiguration.values.set('frontendCustomUrl', 'https://app.example.com');

    await new ConfigurationService().saveConnectionProfile({
      backendEnvironment: 'LOCAL',
      backendCustomUrl: '',
      frontendEnvironment: 'LOCAL',
      frontendCustomUrl: '',
    });

    expect(vscodeConfiguration.updates.slice(0, 2)).toEqual([
      'backendCustomUrl:https://api.example.com',
      'frontendCustomUrl:https://app.example.com',
    ]);
  });
});

describe('ConfigurationService connection defaults', () => {
  beforeEach(() => {
    vscodeConfiguration.values.clear();
    vi.clearAllMocks();
  });

  it('falls back to CLOUD when no environment is set', () => {
    const read = new ConfigurationService().read();
    expect(read.backendEnvironment).toBe('CLOUD');
    expect(read.frontendEnvironment).toBe('CLOUD');
    expect(read.backendUrl).toBe('https://claw-ai.co');
  });

  it('keeps an explicit LOCAL and maps an invalid value by the legacy URL', () => {
    vscodeConfiguration.values.set('backendEnvironment', 'LOCAL');
    expect(new ConfigurationService().read().backendEnvironment).toBe('LOCAL');
    vscodeConfiguration.values.set('backendEnvironment', 'bogus');
    vscodeConfiguration.values.set('backendUrl', 'https://claw.local');
    expect(new ConfigurationService().read().backendEnvironment).toBe('LOCAL');
  });

  it('reports which settings the user set themselves and writes LOCAL globally', async () => {
    vscodeConfiguration.configuration.inspect.mockImplementation((key: string) =>
      key === 'backendEnvironment' ? { globalValue: 'CLOUD' } : {},
    );
    const service = new ConfigurationService();
    expect(service.inspectConnectionDefaults()).toEqual({
      backendEnvironmentExplicit: true,
      frontendEnvironmentExplicit: false,
      legacyBackendUrl: undefined,
    });
    await service.writeLocalEnvironment('frontendEnvironment');
    expect(vscodeConfiguration.configuration.update).toHaveBeenCalledWith(
      'frontendEnvironment',
      'LOCAL',
      1,
    );
  });
});
