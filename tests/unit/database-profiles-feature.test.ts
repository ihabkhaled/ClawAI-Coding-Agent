import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface PickItem {
  readonly label: string;
}
interface InputOptions {
  readonly password?: boolean;
  readonly value?: string;
  readonly prompt?: string;
  readonly validateInput?: (value: string) => string | undefined;
}

const mock = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  picks: [] as (string | undefined)[],
  inputs: [] as (string | undefined)[],
  inputOptions: [] as unknown[],
  trusted: true,
  information: vi.fn(async (_message: string) => undefined),
  warning: vi.fn(async (_message: string) => undefined),
  error: vi.fn(async (_message: string) => undefined),
  manifests: [] as unknown[],
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_, index: string) => String(args[Number(index)])),
  },
  workspace: {
    get isTrusted() {
      return mock.trusted;
    },
  },
  window: {
    showQuickPick: async (items: readonly PickItem[]) => {
      const wanted = mock.picks.shift();
      return wanted === undefined ? undefined : items.find((item) => item.label === wanted);
    },
    showInputBox: async (options: InputOptions) => {
      mock.inputOptions.push(options);
      return mock.inputs.shift();
    },
    showInformationMessage: mock.information,
    showWarningMessage: mock.warning,
    showErrorMessage: mock.error,
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      mock.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
}));

vi.mock('../../src/infrastructure/vscode-runtime-host-probe', () => ({
  probeRuntimeHost: () => ({ probed: true }),
}));
vi.mock('../../src/infrastructure/vscode-runtime-target-adapter', () => ({
  buildRuntimeCapabilityManifest: (probe: unknown) => {
    mock.manifests.push(probe);
    return { manifest: mock.manifests.length };
  },
}));

const { registerDatabaseProfiles } =
  await import('../../src/services/features/database-profiles-feature');
const { databaseProfileVault } = await import('../../src/services/database-profile-vault');

const password = 'Tr0ub4dor-pw';
const directory = mkdtempSync(path.join(tmpdir(), 'clawai-db-profile-'));
const databaseFile = path.join(directory, 'sample.db');
writeFileSync(databaseFile, '');
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

function setup() {
  const secrets = new Map<string, string>();
  const state = new Map<string, unknown>();
  const context = {
    secrets: {
      get: async (key: string) => secrets.get(key),
      store: async (key: string, value: string) => void secrets.set(key, value),
      delete: async (key: string) => void secrets.delete(key),
    },
    workspaceState: {
      get: (key: string) => state.get(key),
      update: async (key: string, value: unknown) => void state.set(key, value),
    },
    extension: { packageJSON: { version: '9.9.9' } },
  };
  const setCapabilityManifest = vi.fn();
  const host = { context, state: { setCapabilityManifest } } as unknown as FeatureHost;
  registerDatabaseProfiles(host);
  return { secrets, state, host, setCapabilityManifest, vault: databaseProfileVault(context) };
}

const add = (): Promise<void> =>
  mock.commands.get('clawAI.database.addProfile')?.() ?? Promise.resolve();
const remove = (): Promise<void> =>
  mock.commands.get('clawAI.database.removeProfile')?.() ?? Promise.resolve();

describe('database profile commands', () => {
  beforeEach(() => {
    mock.commands.clear();
    mock.picks.length = 0;
    mock.inputs.length = 0;
    mock.inputOptions.length = 0;
    mock.manifests.length = 0;
    mock.trusted = true;
    mock.information.mockClear();
    mock.warning.mockClear();
    mock.error.mockClear();
  });

  it('registers both commands', () => {
    setup();
    expect([...mock.commands.keys()].sort()).toEqual([
      'clawAI.database.addProfile',
      'clawAI.database.removeProfile',
    ]);
  });

  it('stores the connection only in secret storage, with labels from host and database', async () => {
    const { secrets, state, vault, setCapabilityManifest } = setup();
    const connection = `postgresql://reporter:${password}@db.internal:5432/appdb?sslmode=require&password=${password}`;
    mock.picks.push('PostgreSQL', 'Production');
    mock.inputs.push(connection, 'Reporting replica');
    await add();

    const [saved] = vault.list();
    expect(saved).toMatchObject({
      label: 'Reporting replica',
      engine: 'postgresql',
      environment: 'production',
      hostLabel: 'db.internal:5432',
      databaseLabel: 'appdb',
    });
    expect(await vault.resolve(saved?.profileId ?? '')).toBe(connection);
    expect([...secrets.values()].join()).toContain(password);
    expect(JSON.stringify([...state.entries()])).not.toContain(password);
    expect(JSON.stringify([...state.entries()])).not.toContain('reporter');
    expect(JSON.stringify([...state.entries()])).not.toContain('sslmode');
    expect(mock.information.mock.calls.flat().join()).not.toContain(password);
    expect(setCapabilityManifest).toHaveBeenCalledTimes(1);
    expect(mock.manifests).toHaveLength(1);
  });

  it('asks for the connection in a password box, with the default label and the production note', async () => {
    setup();
    mock.picks.push('MySQL', 'Local');
    mock.inputs.push(`mysql://u:${password}@localhost:3306/shop`, 'Shop');
    await add();
    const [connectionBox, labelBox] = mock.inputOptions as InputOptions[];
    expect(connectionBox?.password).toBe(true);
    expect(connectionBox?.prompt).toContain('Production writes stay switched off');
    expect(labelBox?.value).toBe('mysql localhost:3306');
  });

  it('sqlite takes a file path in a plain box and shows only the file name', async () => {
    const { vault } = setup();
    mock.picks.push('SQLite', 'Test');
    mock.inputs.push(databaseFile, 'Sample');
    await add();
    const [connectionBox] = mock.inputOptions as InputOptions[];
    expect(connectionBox?.password).toBe(false);
    expect(vault.list()[0]).toMatchObject({ hostLabel: 'local file', databaseLabel: 'sample.db' });
    expect(await vault.resolve(vault.list()[0]?.profileId ?? '')).toBe(databaseFile);
  });

  it('validation errors never echo what was typed', async () => {
    setup();
    mock.picks.push('PostgreSQL', 'Local');
    mock.inputs.push(undefined);
    await add();
    const validate = (mock.inputOptions[0] as InputOptions).validateInput;
    const typed = [
      `mysql://u:${password}@h:3306/d`,
      `not a url ${password}`,
      `postgresql://u:${password}@/d`,
      '',
      `postgresql://u:${password}@h/d\nx`,
    ];
    for (const value of typed) {
      const message = validate?.(value);
      expect(message, value).toBeDefined();
      expect(message).not.toContain(password);
    }
    expect(validate?.(`postgresql://u:${password}@h:5432/d`)).toBeUndefined();
    expect(validate?.(`postgres://u:${password}@h:5432/d`)).toBeUndefined();
  });

  it('sqlite refuses a path that is not a file, or starts with a dash', async () => {
    setup();
    mock.picks.push('SQLite', 'Local');
    mock.inputs.push(undefined);
    await add();
    const validate = (mock.inputOptions[0] as InputOptions).validateInput;
    expect(validate?.(path.join(directory, 'missing.db'))).toBeDefined();
    expect(validate?.(directory)).toBeDefined();
    expect(validate?.('-init')).toBeDefined();
    expect(validate?.(databaseFile)).toBeUndefined();
  });

  it.each([
    ['engine', [undefined], []],
    ['environment', ['PostgreSQL', undefined], []],
    ['connection', ['PostgreSQL', 'Local'], [undefined]],
    ['label', ['PostgreSQL', 'Local'], ['postgresql://u:p@h:5432/d', undefined]],
  ] as const)('cancelling at the %s step saves nothing', async (_step, picks, inputs) => {
    const { secrets, state, vault, setCapabilityManifest } = setup();
    mock.picks.push(...picks);
    mock.inputs.push(...inputs);
    await add();
    expect(vault.list()).toEqual([]);
    expect(secrets.size).toBe(0);
    expect(state.size).toBe(0);
    expect(setCapabilityManifest).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace', async () => {
    const { vault } = setup();
    mock.trusted = false;
    mock.picks.push('PostgreSQL');
    await add();
    expect(mock.warning).toHaveBeenCalledTimes(1);
    expect(mock.inputOptions).toHaveLength(0);
    expect(vault.list()).toEqual([]);
  });

  it('removes a saved connection and its secret, then rebuilds the manifest', async () => {
    const { secrets, vault, setCapabilityManifest } = setup();
    const keep = await vault.save(
      { label: 'Keep', engine: 'redis', environment: 'local', hostLabel: 'h', databaseLabel: 'd' },
      `redis://:${password}@h:6379/0`,
    );
    await vault.save(
      { label: 'Drop', engine: 'mysql', environment: 'test', hostLabel: 'h', databaseLabel: 'd' },
      `mysql://u:${password}@h:3306/d`,
    );
    mock.picks.push('Drop');
    await remove();
    expect(vault.list().map((profile) => profile.label)).toEqual(['Keep']);
    expect(secrets.size).toBe(1);
    expect(await vault.resolve(keep.profileId)).toContain('redis://');
    expect(setCapabilityManifest).toHaveBeenCalledTimes(1);
  });

  it('removing with nothing saved, or cancelling, changes nothing', async () => {
    const { vault, setCapabilityManifest } = setup();
    await remove();
    expect(mock.information).toHaveBeenCalledTimes(1);
    await vault.save(
      { label: 'Only', engine: 'redis', environment: 'local', hostLabel: 'h', databaseLabel: 'd' },
      'redis://h:6379/0',
    );
    mock.picks.push(undefined);
    await remove();
    expect(vault.list()).toHaveLength(1);
    expect(setCapabilityManifest).not.toHaveBeenCalled();
  });
});
