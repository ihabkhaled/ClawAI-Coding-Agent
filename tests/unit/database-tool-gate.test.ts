import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { DATABASE_CLIENT_PROGRAMS } from '../../src/infrastructure/database-clients.constants';
import {
  DATABASE_NOT_CONFIGURED_MESSAGE,
  DatabaseToolExecutor,
  databaseToolDefinition,
} from '../../src/infrastructure/database-tool-executor';
import { DATABASE_ENGINE_CLIENTS } from '../../src/services/database-engine-clients.constants';
import {
  DatabaseProfileVault,
  readDatabaseProfiles,
} from '../../src/services/database-profile-vault';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

function invocation(operation: string, args: Record<string, unknown> = {}): ToolInvocation {
  return {
    schemaVersion: '2.0',
    toolName: databaseToolDefinition.name,
    operation,
    arguments: args,
  } as unknown as ToolInvocation;
}

function executor(profiles: readonly unknown[]) {
  const execute = vi.fn(async () => ({}));
  const instance = new DatabaseToolExecutor(
    { list: () => profiles } as unknown as DatabaseProfileVault,
    { execute } as never,
    {} as never,
  );
  return { instance, execute };
}

describe('database tool second lock', () => {
  it.each(databaseToolDefinition.operations)('%s is refused with no saved profile', async (op) => {
    const { instance, execute } = executor([]);
    await expect(instance.execute(invocation(op, { rootKey: 'r' }))).rejects.toThrow(
      DATABASE_NOT_CONFIGURED_MESSAGE,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('the message tells the user which command adds a connection', () => {
    expect(DATABASE_NOT_CONFIGURED_MESSAGE).toBe(
      'Database profiles are not configured. The user adds one with the command ClawAI: Add database connection.',
    );
  });

  it('works as before once a profile exists', async () => {
    const { instance } = executor([{ profileId: 'p' }]);
    await expect(instance.execute(invocation('profiles'))).resolves.toEqual({
      structured: { profiles: [{ profileId: 'p' }] },
    });
  });
});

describe('profile reading', () => {
  it('reads only valid metadata from the workspace state and treats anything else as none', () => {
    const state = (value: unknown) => ({ get: () => value, update: async () => undefined });
    expect(readDatabaseProfiles(state(undefined))).toEqual([]);
    expect(readDatabaseProfiles(state('nope'))).toEqual([]);
    expect(readDatabaseProfiles(state([{ label: 'no id' }, 42]))).toEqual([]);
    expect(
      readDatabaseProfiles(
        state([
          {
            profileId: 'database:0001',
            label: 'L',
            engine: 'redis',
            environment: 'local',
            hostLabel: 'h',
            databaseLabel: 'd',
          },
        ]),
      ),
    ).toHaveLength(1);
  });

  it('a settings or workspace file cannot create a profile: the list comes from workspace state only', () => {
    // The vault reads one memento key and nothing else; no setting or file is consulted.
    const get = vi.fn(() => undefined);
    const vault = new DatabaseProfileVault(
      { get: async () => undefined, store: async () => undefined, delete: async () => undefined },
      { get, update: async () => undefined },
    );
    expect(vault.list()).toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('client list', () => {
  it('has every client the engine table names, and not curl', () => {
    for (const { client } of Object.values(DATABASE_ENGINE_CLIENTS))
      if (client !== 'curl') expect(DATABASE_CLIENT_PROGRAMS).toContain(client);
    expect(DATABASE_CLIENT_PROGRAMS).not.toContain('curl');
  });
});
