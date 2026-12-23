import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeGenericToken } from '../helpers/fake-secrets';

import {
  basicPlatform,
  hostedPlatform,
  localPlatform,
  memorySecrets,
} from './platform-connection.helpers';

import type { FeatureHost } from '../../src/services/feature-host.types';

const ui = vi.hoisted(() => ({
  commands: new Map<string, (argument?: unknown) => Promise<void>>(),
  copy: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  input: vi.fn(),
  pick: vi.fn(),
  update: vi.fn(),
  execute: vi.fn(),
  open: vi.fn(),
  trusted: true,
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1 },
  QuickPickItemKind: { Separator: -1 },
  Uri: { parse: (url: string) => url },
  commands: {
    executeCommand: ui.execute,
    registerCommand: (id: string, run: (argument?: unknown) => Promise<void>) => {
      ui.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  env: { clipboard: { writeText: ui.copy }, openExternal: ui.open },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: {
    showErrorMessage: ui.error,
    showInformationMessage: ui.info,
    showInputBox: ui.input,
    showQuickPick: ui.pick,
    showWarningMessage: ui.warning,
  },
  workspace: {
    get isTrusted() {
      return ui.trusted;
    },
    getConfiguration: () => ({ update: ui.update }),
  },
}));
vi.mock('../../src/core/platforms/platform-catalog', async () => {
  const { platformFixtures } = await import('./platform-connection.helpers');
  return {
    PLATFORM_CATALOG: platformFixtures,
    findPlatform: (id: string) => platformFixtures.find((entry) => entry.id === id),
  };
});
vi.mock('../../src/services/mcp-registration', async () => {
  const { McpCredentialService } = await import('../../src/services/mcp-credential-service');
  return {
    mcpCredentialService: (context: { secrets: never }) =>
      new McpCredentialService({
        secrets: context.secrets,
        workspaceRoot: () => undefined,
        workspaceTrusted: () => ui.trusted,
      }),
  };
});

const { registerPlatformConnections } =
  await import('../../src/services/features/platform-connections-feature');

let setting: unknown;
let secrets = memorySecrets([]);
const logged = vi.fn();

function run(id: string, argument?: unknown): Promise<void> {
  registerPlatformConnections({
    context: { secrets },
    configuration: { mcpServers: () => setting },
    logger: { error: logged },
    state: { snapshot: { organizationPolicy: undefined } },
    workspaceScope: {},
  } as unknown as FeatureHost);
  return ui.commands.get(id)?.(argument) ?? Promise.reject(new Error('not registered'));
}

/** Picks the item whose label is `label`, whichever list is shown. */
function choose(label: string) {
  return async (items: readonly { readonly label: string }[]) =>
    items.find((item) => item.label === label);
}

beforeEach(() => {
  for (const mock of [
    ui.warning,
    ui.info,
    ui.error,
    ui.input,
    ui.pick,
    ui.execute,
    ui.open,
    ui.copy,
  ]) {
    mock.mockReset();
  }
  logged.mockReset();
  ui.trusted = true;
  ui.update.mockReset();
  ui.update.mockImplementation(async (_key: string, value: unknown) => {
    setting = value;
  });
  setting = undefined;
  secrets = memorySecrets([]);
});

describe('connecting a platform', () => {
  it('groups by category, shows the publisher, confirms the address, and writes the user setting', async () => {
    ui.pick.mockImplementation(choose('Hosted Demo'));
    ui.input.mockResolvedValue(' acme ');
    ui.warning.mockResolvedValue('Connect');
    await run('clawAI.connectPlatform');
    const [items, options] = ui.pick.mock.calls[0] ?? [];
    expect(items).toMatchObject([
      { label: 'Design', kind: -1 },
      { label: 'Basic Demo' },
      { label: 'Hosted Demo', description: 'Published by the vendor' },
      { label: 'Own App Demo' },
      { label: 'Databases', kind: -1 },
      { label: 'Local Demo', description: 'Published by the community' },
    ]);
    expect(options).toMatchObject({ matchOnDescription: true, matchOnDetail: true });
    const detail = String((ui.warning.mock.calls[0]?.[1] as { detail?: unknown }).detail);
    expect(detail).toContain('Address: https://acme.example.com/mcp');
    expect(detail).toContain('Publisher: Published by the vendor');
    expect(detail).toContain('Sign-in: In your browser');
    expect(detail).toContain('ClawAI is not affiliated with or endorsed by them.');
    expect(detail).toContain(hostedPlatform.docsUrl);
    expect(ui.update).toHaveBeenCalledExactlyOnceWith(
      'mcpServers',
      {
        servers: {
          'hosted-demo': { type: 'http', url: 'https://acme.example.com/mcp', oauth: {} },
        },
      },
      1,
    );
  });

  it('checks each value while it is typed', async () => {
    ui.pick.mockImplementation(choose('Hosted Demo'));
    ui.input.mockResolvedValue(undefined);
    await run('clawAI.connectPlatform');
    const { validateInput } = ui.input.mock.calls[0]?.[0] as {
      validateInput: (value: string) => string | undefined;
    };
    expect(validateInput('acme')).toBeUndefined();
    expect(validateInput('')).toBe('Enter a value.');
    expect(validateInput('evil.test/')).toBe(
      'This value does not have the expected form. Expected something like acme.',
    );
    expect(ui.update).not.toHaveBeenCalled();
  });

  it('says "added", not "connected", before anyone has signed in', async () => {
    ui.pick.mockImplementation(choose('Hosted Demo'));
    ui.input.mockResolvedValue('acme');
    ui.warning.mockResolvedValue('Connect');
    await run('clawAI.connectPlatform');
    expect(ui.info.mock.calls[0]?.[0]).toBe(
      'Hosted Demo is added. Your browser opens to sign in the first time the agent uses it.',
    );
    expect(JSON.stringify(ui.info.mock.calls)).not.toContain('is connected');
  });

  it('marks every row as not tested, and a row that needs your own app, in the list itself', async () => {
    ui.pick.mockImplementation(choose('Hosted Demo'));
    ui.input.mockResolvedValue(undefined);
    await run('clawAI.connectPlatform');
    const [items] = ui.pick.mock.calls[0] ?? [];
    const rows = (
      items as readonly { label: string; description?: string; detail?: string }[]
    ).filter((item) => item.detail !== undefined);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.detail).toContain('Not tested yet');
    expect(rows.find((row) => row.label === 'Own App Demo')?.description).toContain(
      'Needs your own app',
    );
    expect(rows.find((row) => row.label === 'Hosted Demo')?.description).not.toContain(
      'Needs your own app',
    );
  });

  it('says what a value should look like when it has an example', async () => {
    const { platformInputProblemText } =
      await import('../../src/services/platform-connection-labels');
    expect(platformInputProblemText('pattern', 'acme')).toBe(
      'This value does not have the expected form. Expected something like acme.',
    );
    expect(platformInputProblemText('pattern')).toBe('This value does not have the expected form.');
  });

  it('writes nothing when the confirmation is dismissed, also after reading the documentation', async () => {
    ui.pick.mockImplementation(choose('Hosted Demo'));
    ui.input.mockResolvedValue('acme');
    ui.warning.mockResolvedValueOnce('Open Documentation').mockResolvedValueOnce(undefined);
    await run('clawAI.connectPlatform');
    expect(ui.open).toHaveBeenCalledWith(hostedPlatform.docsUrl);
    expect(ui.warning).toHaveBeenCalledTimes(2);
    expect(ui.update).not.toHaveBeenCalled();
  });

  it('shows the full command, and keeps the token out of the settings', async () => {
    const token = fakeGenericToken();
    ui.pick.mockImplementation(choose('Local Demo'));
    ui.warning.mockResolvedValueOnce('Connect').mockResolvedValueOnce('Enter Token');
    ui.input.mockResolvedValue(token);
    await run('clawAI.connectPlatform');
    const detail = String((ui.warning.mock.calls[0]?.[1] as { detail?: unknown }).detail);
    expect(detail).toContain('Command: npx -y local-demo@1.2.3');
    expect(detail).toContain('DEMO_MODE=readonly');
    expect(ui.update).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([setting, ui.info.mock.calls, ui.error.mock.calls])).not.toContain(token);
    await expect(secrets.keys()).resolves.toHaveLength(1);
  });

  it('changes nothing when the user backs out of the token', async () => {
    ui.pick.mockImplementation(choose('Local Demo'));
    ui.warning.mockResolvedValueOnce('Connect').mockResolvedValueOnce(undefined);
    await run('clawAI.connectPlatform');
    expect(ui.update).not.toHaveBeenCalled();
    await expect(secrets.keys()).resolves.toEqual([]);
  });

  it('deletes the token again when the setting could not be written', async () => {
    ui.pick.mockImplementation(choose('Local Demo'));
    ui.warning.mockResolvedValueOnce('Connect').mockResolvedValueOnce('Enter Token');
    ui.input.mockResolvedValue(fakeGenericToken());
    ui.update.mockRejectedValue(new Error('read-only settings'));
    await run('clawAI.connectPlatform');
    await expect(secrets.keys()).resolves.toEqual([]);
    expect(ui.error.mock.calls[0]?.[0]).toContain('read-only settings');
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('takes a platform by id, still confirms, and shows the list for anything else', async () => {
    ui.input.mockResolvedValue('acme');
    ui.warning.mockResolvedValue(undefined);
    await run('clawAI.connectPlatform', 'hosted-demo');
    expect(ui.pick).not.toHaveBeenCalled();
    expect(ui.warning).toHaveBeenCalledTimes(1);
    expect(ui.update).not.toHaveBeenCalled();
    await run('clawAI.connectPlatform', 'nothing-like-it');
    await run('clawAI.connectPlatform', { id: 'hosted-demo' });
    expect(ui.pick).toHaveBeenCalledTimes(2);
  });

  it('shows the redirect address to register, then asks for the client id', async () => {
    const address = 'http://127.0.0.1:47831/auth/callback';
    ui.info
      .mockResolvedValueOnce('Copy Address')
      .mockResolvedValueOnce('I Have a Client ID')
      .mockResolvedValue(undefined);
    ui.input.mockResolvedValue('client-1');
    ui.pick.mockImplementation(choose('It has a client secret'));
    ui.warning.mockResolvedValue('Connect');
    await run('clawAI.connectPlatform', 'own-app-demo');
    expect(ui.copy).toHaveBeenCalledWith(address);
    expect(String((ui.info.mock.calls[0]?.[1] as { detail?: unknown }).detail)).toContain(address);
    expect(String((ui.warning.mock.calls[0]?.[1] as { detail?: unknown }).detail)).toContain(
      `Redirect address: ${address}`,
    );
    expect(setting).toMatchObject({
      servers: {
        'own-app-demo': {
          oauth: { clientId: 'client-1', callbackPort: 47_831, clientSecretRequired: true },
        },
      },
    });
  });

  it('asks for the user name, and keeps only that in the settings', async () => {
    const token = fakeGenericToken();
    ui.input.mockResolvedValueOnce('dev').mockResolvedValueOnce(token);
    ui.warning.mockResolvedValueOnce('Connect').mockResolvedValueOnce('Enter Token');
    await run('clawAI.connectPlatform', basicPlatform.id);
    expect(setting).toMatchObject({
      servers: { 'basic-demo': { credential: { placement: { in: 'basic', username: 'dev' } } } },
    });
    expect(JSON.stringify(setting)).not.toContain(token);
  });

  it('refuses a local platform in an untrusted workspace before asking anything', async () => {
    ui.trusted = false;
    ui.pick.mockImplementation(choose('Local Demo'));
    await run('clawAI.connectPlatform');
    expect(ui.warning.mock.calls[0]?.[0]).toContain('needs a trusted workspace');
    expect(ui.input).not.toHaveBeenCalled();
    expect(ui.update).not.toHaveBeenCalled();
  });
});

describe('connected platforms', () => {
  const connected = {
    servers: {
      'local-demo': {
        command: 'npx',
        args: ['-y', 'local-demo@1.2.3'],
        env: { DEMO_MODE: 'readonly' },
        credential: { placement: { in: 'env', name: 'DEMO_TOKEN' } },
      },
    },
  };

  it('offers to connect when there is none', async () => {
    await run('clawAI.listPlatforms');
    expect(ui.info.mock.calls[0]?.[0]).toBe('No platform is connected yet.');
    expect(ui.pick).not.toHaveBeenCalled();
  });

  it('lists the status and opens the documentation', async () => {
    setting = connected;
    ui.pick
      .mockImplementationOnce(choose('Local Demo'))
      .mockImplementationOnce(choose('Open Documentation'));
    await run('clawAI.listPlatforms');
    expect(ui.pick.mock.calls[0]?.[0]).toMatchObject([
      {
        label: 'Local Demo',
        description: 'Needs a token',
        detail: 'Command: npx -y local-demo@1.2.3',
      },
    ]);
    expect(ui.open).toHaveBeenCalledWith(localPlatform.docsUrl);
  });

  it('disconnects only after a confirmation', async () => {
    setting = connected;
    ui.pick.mockImplementation(choose('Local Demo'));
    ui.warning.mockResolvedValueOnce(undefined);
    await run('clawAI.disconnectPlatform');
    expect(ui.update).not.toHaveBeenCalled();
    ui.warning.mockResolvedValueOnce('Disconnect');
    await run('clawAI.disconnectPlatform');
    expect(setting).toEqual({ servers: {} });
  });

  it('points at the setting when it cannot be read', async () => {
    setting = { nonsense: true };
    ui.warning.mockResolvedValue('Open Settings');
    await run('clawAI.listPlatforms');
    expect(ui.execute).toHaveBeenCalledWith('workbench.action.openSettings', 'clawAI.mcpServers');
    expect(ui.update).not.toHaveBeenCalled();
  });
});
