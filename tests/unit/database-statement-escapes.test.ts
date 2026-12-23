import { describe, expect, it, vi } from 'vitest';

import { classifyDatabaseStatement } from '../../src/core/database-statement-policy';
import { DatabaseWorkbenchService } from '../../src/services/database-workbench-service';

import type {
  DatabaseProfileMetadata,
  DatabaseProfileVault,
} from '../../src/services/database-profile-vault';

/** The real service on a production profile with writes switched off, and an adapter that records what reaches it. */
function setup(engine: DatabaseProfileMetadata['engine']) {
  const metadata: DatabaseProfileMetadata = {
    profileId: 'profile-00000001',
    label: 'Primary',
    engine,
    environment: 'production',
    hostLabel: 'db.internal',
    databaseLabel: 'app',
  };
  const execute = vi.fn(async () => ({ output: 'OK', truncated: false }));
  const approveWrite = vi.fn(async () => true);
  const service = new DatabaseWorkbenchService(
    {
      list: () => [metadata],
      resolve: async () => 'connection',
    } as unknown as DatabaseProfileVault,
    [{ engines: [engine], execute }],
    { productionWritesEnabled: () => false, approveWrite },
  );
  const run = (statement: string) =>
    service.execute({
      profileId: metadata.profileId,
      operation: 'query',
      statement,
      backupAcknowledged: true,
    });
  return { run, execute, approveWrite };
}

describe('a destructive statement dressed as a read', () => {
  it.each([
    ['neo4j', 'MATCH (n) DETACH DELETE n'],
    ['neo4j', 'MATCH (n) RETURN n\n:source /tmp/evil.cypher'],
    ['redis', 'GET a\nFLUSHALL'],
    ['postgresql', 'EXPLAIN ANALYZE DELETE FROM users'],
    ['postgresql', 'SELECT * INTO copy_of_users FROM users'],
    ['postgresql', 'SELECT 1 \\! whoami'],
  ] as const)('never reaches the %s adapter as a read: %j', async (engine, statement) => {
    const { run, execute } = setup(engine);

    await expect(run(statement)).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });

  it('still runs an honest read on each engine', async () => {
    for (const [engine, statement] of [
      ['neo4j', 'MATCH (n) RETURN n LIMIT 5'],
      ['redis', 'GET a'],
      ['postgresql', 'EXPLAIN SELECT * FROM users'],
      ['postgresql', "SELECT 'a\\b' FROM users"],
    ] as const) {
      const { run, execute } = setup(engine);
      await run(statement);
      expect(execute).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps a pragma that only asks a read and one that assigns not a read', () => {
    expect(classifyDatabaseStatement('PRAGMA table_info(users)').classification).toBe('read');
    expect(classifyDatabaseStatement('PRAGMA writable_schema = 1').classification).toBe('admin');
  });
});
