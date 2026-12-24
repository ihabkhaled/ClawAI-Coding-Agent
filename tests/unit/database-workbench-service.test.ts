import { describe, expect, it, vi } from 'vitest';

import { DatabaseWorkbenchService } from '../../src/services/database-workbench-service';

import type {
  DatabaseProfileMetadata,
  DatabaseProfileVault,
} from '../../src/services/database-profile-vault';
import type { DatabaseAdapter } from '../../src/services/database-workbench-service';

const writeStatement = "UPDATE users SET name = 'x' WHERE id = 1";

function profile(overrides: Partial<DatabaseProfileMetadata> = {}): DatabaseProfileMetadata {
  return {
    profileId: 'profile-00000001',
    label: 'Primary',
    engine: 'postgresql',
    environment: 'production',
    hostLabel: 'db.internal',
    databaseLabel: 'app',
    ...overrides,
  };
}

function vault(metadata: DatabaseProfileMetadata): DatabaseProfileVault {
  return {
    list: vi.fn(() => [metadata]),
    resolve: vi.fn(async () => 'postgresql://user:pass@db.internal:5432/app'),
  } as unknown as DatabaseProfileVault;
}

function adapter() {
  const execute = vi.fn(async () => ({ output: 'OK', truncated: false }));
  const port: DatabaseAdapter = {
    engines: ['postgresql'],
    execute,
  };
  return { port, execute };
}

function approvals(options: { productionWritesEnabled: boolean; approveWrite?: boolean }) {
  return {
    productionWritesEnabled: vi.fn(() => options.productionWritesEnabled),
    approveWrite: vi.fn(async () => options.approveWrite ?? true),
  };
}

describe('DatabaseWorkbenchService', () => {
  it('refuses a production write when production writes are disabled', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: false }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: true,
      }),
    ).rejects.toThrow(/production database writes are disabled/iu);
  });

  it('allows a production write once production writes are enabled and backup is acknowledged', async () => {
    const metadata = profile();
    const { port, execute } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true }),
    );

    const receipt = await service.execute({
      profileId: metadata.profileId,
      operation: 'query',
      statement: writeStatement,
      backupAcknowledged: true,
    });

    expect(receipt.classification).toBe('write');
    expect(execute).toHaveBeenCalled();
  });

  it('refuses a production write with no backup acknowledgement even when the guard passes', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: false,
      }),
    ).rejects.toThrow(/backup acknowledgement/iu);
  });

  it('refuses a write that the approval port declines even when the production guard passes', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true, approveWrite: false }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: true,
      }),
    ).rejects.toThrow(/was not approved/iu);
  });

  it('does not block a non-production connection write with the production guard', async () => {
    const metadata = profile({ environment: 'local' });
    const { port, execute } = adapter();
    const approvalPort = approvals({ productionWritesEnabled: false });
    const service = new DatabaseWorkbenchService(vault(metadata), [port], approvalPort);

    const receipt = await service.execute({
      profileId: metadata.profileId,
      operation: 'query',
      statement: writeStatement,
      backupAcknowledged: false,
    });

    expect(receipt.classification).toBe('write');
    expect(execute).toHaveBeenCalled();
    expect(approvalPort.productionWritesEnabled).not.toHaveBeenCalled();
  });
});

describe('engines with no server-side read-only mode ask about every statement', () => {
  const password = 'Tr0ub4dor-pw';
  const connection = `scheme://reporter:${password}@db.internal:1234/app`;
  const everyEngine = [
    'postgresql',
    'mysql',
    'mariadb',
    'sqlite',
    'redis',
    'sqlserver',
    'cockroachdb',
    'oracle',
    'mongodb',
    'elasticsearch',
    'opensearch',
    'neo4j',
  ] as const;

  function setup(engine: DatabaseProfileMetadata['engine'], output = 'OK') {
    const metadata = profile({ engine, environment: 'development' });
    const execute = vi.fn(async () => ({ output, truncated: false }));
    const port: DatabaseAdapter = { engines: everyEngine, execute };
    const gate = approvals({ productionWritesEnabled: false });
    const vaultDouble = {
      list: vi.fn(() => [metadata]),
      resolve: vi.fn(async () => connection),
    } as unknown as DatabaseProfileVault;
    const service = new DatabaseWorkbenchService(vaultDouble, [port], gate);
    const run = (statement: string, extra: Record<string, unknown> = {}) =>
      service.execute({ profileId: metadata.profileId, operation: 'query', statement, ...extra });
    return { run, gate, execute };
  }

  it.each([
    ['mongodb', '{"find":"users"}'],
    ['redis', 'GET key'],
    ['sqlserver', 'SELECT 1'],
    ['neo4j', 'MATCH (n) RETURN n'],
    ['elasticsearch', '{"query":{"match_all":{}}}'],
    ['opensearch', '{"query":{"match_all":{}}}'],
  ] as const)('%s: a read is asked, with the reason', async (engine, statement) => {
    const { run, gate, execute } = setup(engine);
    await run(statement);
    expect(gate.approveWrite).toHaveBeenCalledTimes(1);
    const request = (gate.approveWrite.mock.calls as unknown[][])[0]?.[5] as { reason?: string };
    expect(request.reason).toBe('no-read-only-mode');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['mongodb', '{"find":"users"}'],
    ['redis', 'GET key'],
  ] as const)('%s: a declined read never reaches the client', async (engine, statement) => {
    const { run, gate, execute } = setup(engine);
    gate.approveWrite.mockResolvedValueOnce(false);
    await expect(run(statement)).rejects.toThrow(/not approved/u);
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(['postgresql', 'cockroachdb', 'mysql', 'mariadb', 'sqlite', 'oracle'] as const)(
    '%s has a read-only session, so a plain read is not asked',
    async (engine) => {
      const { run, gate, execute } = setup(engine);
      await run('SELECT 1');
      expect(gate.approveWrite).not.toHaveBeenCalled();
      expect(execute).toHaveBeenCalledTimes(1);
    },
  );

  it('a write is asked on an engine with a session and on one without', async () => {
    for (const [engine, statement] of [
      ['postgresql', "UPDATE t SET a = 'x' WHERE id = 1"],
      ['redis', 'SET k v'],
    ] as const) {
      const { run, gate } = setup(engine);
      await run(statement);
      expect(gate.approveWrite).toHaveBeenCalledTimes(1);
      const request = (gate.approveWrite.mock.calls as unknown[][])[0]?.[5] as { reason?: string };
      expect(request.reason).toBeUndefined();
    }
  });

  it('a production write is refused before any approval, on both kinds of engine', async () => {
    for (const [engine, statement] of [
      ['postgresql', 'DELETE FROM t WHERE id = 1'],
      ['redis', 'DEL k'],
    ] as const) {
      const metadata = profile({ engine, environment: 'production' });
      const gate = approvals({ productionWritesEnabled: false });
      const { port, execute } = adapter();
      const service = new DatabaseWorkbenchService(
        vault(metadata),
        [{ ...port, engines: [engine] }],
        gate,
      );
      await expect(
        service.execute({ profileId: metadata.profileId, operation: 'query', statement }),
      ).rejects.toThrow(/Production database writes are disabled/u);
      expect(gate.approveWrite).not.toHaveBeenCalled();
      expect(execute).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['redis', 'KEYS *'],
    ['redis', 'FLUSHALL'],
    ['mongodb', '{"find":"u","filter":{"$where":"1"}}'],
    ['postgresql', 'SELECT 1; DELETE FROM t'],
    ['postgresql', 'COMMIT; DROP TABLE t'],
    ['mysql', 'SELECT 1; DROP TABLE t'],
  ] as const)('%s: %s is refused before any approval or client', async (engine, statement) => {
    const { run, gate, execute } = setup(engine);
    await expect(run(statement)).rejects.toThrow(/class is blocked/u);
    expect(gate.approveWrite).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('the connection, its password and the pair never reach the receipt', async () => {
    const { run } = setup(
      'postgresql',
      `row ${password}\nfrom ${connection}\nlogin reporter:${password}\nretry mysql://other:hunter22@x/y`,
    );
    const receipt = await run('SELECT 1');
    expect(receipt.output).not.toContain(password);
    expect(receipt.output).not.toContain('db.internal:1234');
    expect(receipt.output).not.toContain('hunter22');
    expect(JSON.stringify(receipt)).not.toContain(password);
  });
});
