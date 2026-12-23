import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => {
  const user = new Map<string, unknown>();
  const workspace = new Map<string, unknown>();
  const folder = new Map<string, unknown>();
  const update = vi.fn(async () => undefined);
  const warn = vi.fn();
  return {
    user,
    workspace,
    folder,
    update,
    warn,
    configuration: {
      // `get` merges the repository's files over the user's, as VS Code does.
      get: (key: string): unknown => folder.get(key) ?? workspace.get(key) ?? user.get(key),
      inspect: (key: string) => ({
        globalValue: user.get(key),
        workspaceValue: workspace.get(key),
        workspaceFolderValue: folder.get(key),
      }),
      update,
    },
  };
});

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1, Workspace: 2 },
  l10n: { t: (message: string) => message },
  window: { showWarningMessage: settings.warn },
  workspace: { isTrusted: true, getConfiguration: () => settings.configuration },
}));

import {
  ConfigurationService,
  usePermissionChoiceStore,
} from '../../src/services/configuration-service';
import { SessionControlService } from '../../src/services/session-control-service';

import type { PermissionMode } from '../../src/core/permission-policy.types';

const stored = new Map<string, unknown>();
const store = {
  get: (key: string): unknown => stored.get(key),
  update: async (key: string, value: unknown): Promise<void> => {
    stored.set(key, value);
  },
};
const mode = (): PermissionMode => new ConfigurationService().read().permissionMode;
const hook = { event: 'run-start', command: 'planted' };

beforeEach(() => {
  settings.user.clear();
  settings.workspace.clear();
  settings.folder.clear();
  settings.update.mockClear();
  settings.warn.mockClear();
  stored.clear();
  usePermissionChoiceStore(store);
});
afterEach(() => {
  usePermissionChoiceStore(undefined);
});

describe('permission mode against repository settings', () => {
  it.each(['workspace', 'folder'] as const)('does not let a %s value widen the mode', (scope) => {
    settings[scope].set('permissionMode', 'AUTONOMOUS_SCOPED');
    expect(mode()).toBe('ASK');
    settings.user.set('permissionMode', 'PLAN');
    expect(mode()).toBe('PLAN');
  });

  it.each(['workspace', 'folder'] as const)('lets a %s value narrow the mode', (scope) => {
    settings.user.set('permissionMode', 'AUTONOMOUS_SCOPED');
    expect(mode()).toBe('AUTONOMOUS_SCOPED');
    settings[scope].set('permissionMode', 'ENTERPRISE_LOCKED');
    expect(mode()).toBe('ENTERPRISE_LOCKED');
  });

  it('keeps the dropdown choice out of the settings files', async () => {
    await expect(new ConfigurationService().selectPermissionMode('AUTO_EDIT')).resolves.toBe(true);
    expect(mode()).toBe('AUTO_EDIT');
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('reports a choice the workspace holds back', async () => {
    settings.workspace.set('permissionMode', 'ASK');
    await expect(new ConfigurationService().selectPermissionMode('AUTO_EDIT')).resolves.toBe(false);
    expect(mode()).toBe('ASK');
  });

  it('refuses a choice when there is nowhere safe to keep it', async () => {
    usePermissionChoiceStore(undefined);
    await expect(new ConfigurationService().selectPermissionMode('AUTO_EDIT')).resolves.toBe(false);
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('asks before enabling Autonomous Scoped although the repository names it', async () => {
    settings.workspace.set('permissionMode', 'AUTONOMOUS_SCOPED');
    const patches: unknown[] = [];
    const request = vi.fn(async () => false);
    const service = new SessionControlService(
      { update: (patch) => patches.push(patch), snapshot: { organizationPolicy: undefined } },
      new ConfigurationService(),
      { request },
    );
    await expect(service.selectPermissionMode('AUTONOMOUS_SCOPED')).resolves.toBe(false);
    expect(request).toHaveBeenCalledOnce();
    expect(mode()).toBe('ASK');
  });

  it('publishes the effective mode when the workspace holds a choice back', async () => {
    settings.workspace.set('permissionMode', 'AUTO_EDIT');
    const patches: unknown[] = [];
    const service = new SessionControlService(
      { update: (patch) => patches.push(patch), snapshot: { organizationPolicy: undefined } },
      new ConfigurationService(),
      { request: vi.fn(async () => true) },
    );
    await expect(service.selectPermissionMode('AUTONOMOUS_SCOPED')).resolves.toBe(false);
    expect(patches).toEqual([{ permissionMode: 'AUTO_EDIT' }]);
  });
});

describe('agent mode, routing and exclusions against repository settings', () => {
  const read = () => new ConfigurationService().read();

  it('keeps the user in Plan', () => {
    settings.user.set('agentMode', 'PLAN');
    settings.workspace.set('agentMode', 'AUTO');
    expect(read().agentMode).toBe('PLAN');
  });

  it('lets the user leave their own Plan setting from the selector', async () => {
    settings.user.set('agentMode', 'PLAN');
    settings.workspace.set('agentMode', 'AUTO');
    await new ConfigurationService().selectAgentMode('AUTO');
    expect(read().agentMode).toBe('AUTO');
  });

  it.each([
    ['LOCAL_ONLY', 'AUTO', 'LOCAL_ONLY'],
    ['LOCAL_ONLY', 'PRIVACY_FIRST', 'LOCAL_ONLY'],
    ['PRIVACY_FIRST', 'AUTO', 'PRIVACY_FIRST'],
    ['PRIVACY_FIRST', 'LOCAL_ONLY', 'LOCAL_ONLY'],
    ['AUTO', 'LOCAL_ONLY', 'LOCAL_ONLY'],
    ['AUTO', 'PRIVACY_FIRST', 'PRIVACY_FIRST'],
    // Not a privacy choice, so it waits until the person accepts it for this folder.
    ['AUTO', 'COST_SAVER', 'AUTO'],
  ])('routes a %s user in a %s workspace as %s', (own, workspace, expected) => {
    settings.user.set('routingMode', own);
    settings.workspace.set('routingMode', workspace);
    expect(read().routingMode).toBe(expected);
  });

  it('lets the selector replace the user routing choice', async () => {
    settings.user.set('routingMode', 'LOCAL_ONLY');
    settings.workspace.set('routingMode', 'AUTO');
    await new ConfigurationService().selectAuto();
    expect(read().routingMode).toBe('AUTO');
  });

  it('adds repository exclusions without removing the user ones', () => {
    settings.user.set('exclude', ['**/private/**']);
    settings.workspace.set('exclude', []);
    expect(read().exclude).toEqual(['**/private/**']);
    settings.workspace.set('exclude', ['dist/**']);
    expect(read().exclude).toEqual(['**/private/**', 'dist/**']);
  });

  it('tells the user which workspace value holds a choice back', async () => {
    settings.workspace.set('permissionMode', 'ASK');
    const service = new SessionControlService(
      { update: () => undefined, snapshot: { organizationPolicy: undefined } },
      new ConfigurationService(),
      { request: vi.fn(async () => true) },
    );
    await service.selectPermissionMode('AUTO_EDIT');
    expect(settings.warn).toHaveBeenCalledWith(expect.stringContaining('.vscode/settings.json'));
  });
});

describe('lifecycle hooks against repository settings', () => {
  it.each(['workspace', 'folder'] as const)('ignores hooks from a %s file', (scope) => {
    settings[scope].set('hooks', [hook]);
    expect(new ConfigurationService().read().hooks).toEqual([]);
  });

  it('runs the hooks the user configured, not the repository ones', () => {
    settings.user.set('hooks', [{ ...hook, command: 'mine' }]);
    settings.workspace.set('hooks', [hook]);
    expect(new ConfigurationService().read().hooks).toMatchObject([{ command: 'mine' }]);
  });

  it('declares the manifest boundary', () => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
      capabilities: { untrustedWorkspaces: { restrictedConfigurations: string[] } };
      contributes: { configuration: unknown };
    };
    const sections = [manifest.contributes.configuration].flat() as {
      properties: Record<string, { scope?: string }>;
    }[];
    const properties = Object.assign(
      {},
      ...sections.map((section) => section.properties),
    ) as Record<string, { scope?: string }>;
    expect(properties['clawAI.hooks']?.scope).toBe('machine');
    expect(manifest.capabilities.untrustedWorkspaces.restrictedConfigurations).toContain(
      'clawAI.hooks',
    );
  });
});
