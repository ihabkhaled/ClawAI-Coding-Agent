import { beforeEach, describe, expect, it, vi } from 'vitest';

import { classifyDatabaseStatement } from '../../src/core/database-statement-policy';
import { runCommandSpec } from '../../src/infrastructure/bounded-command-runner';
import { readOnlySession } from '../../src/services/database-read-only-session';
import { SqlCliDatabaseAdapter } from '../../src/services/database-workbench-service';

import type { DatabaseProfileMetadata } from '../../src/services/database-profile-vault';
import type { DatabaseRequest } from '../../src/services/database-workbench-service';

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({
  runCommandSpec: vi.fn(async () => ({ exitCode: 0, stdout: 'ok', stderr: '', truncated: false })),
}));

const profile = (engine: DatabaseProfileMetadata['engine']): DatabaseProfileMetadata => ({
  profileId: 'profile-00000001',
  label: 'x',
  engine,
  environment: 'development',
  hostLabel: 'h',
  databaseLabel: 'd',
});
const request: DatabaseRequest = {
  profileId: 'profile-00000001',
  operation: 'query',
  statement: 'x',
  rowLimit: 10,
  timeoutMs: 1000,
  outputLimitBytes: 4096,
  backupAcknowledged: false,
};

async function sent(engine: DatabaseProfileMetadata['engine'], url: string, statement: string) {
  vi.mocked(runCommandSpec).mockClear();
  await new SqlCliDatabaseAdapter().execute(profile(engine), url, request, statement);
  const call = vi.mocked(runCommandSpec).mock.lastCall;
  if (call === undefined) throw new Error('nothing was sent');
  return { spec: call[0] as { arguments: string[]; stdin: string }, environment: call[3] };
}

describe('database reads run in a read-only session on the server', () => {
  beforeEach(() => vi.mocked(runCommandSpec).mockClear());

  it('postgresql: read-only transaction, session default, stop on error', async () => {
    const { spec, environment } = await sent(
      'postgresql',
      'postgresql://u:p@h:5432/d',
      'SELECT w();',
    );
    expect(spec.stdin).toMatch(
      /^BEGIN READ ONLY;\nSELECT \* FROM \(SELECT w\(\)\) AS claw_bounded LIMIT 10;\nROLLBACK;/u,
    );
    expect(spec.arguments).toContain('ON_ERROR_STOP=1');
    expect(environment?.PGOPTIONS).toBe('-c default_transaction_read_only=on');
  });

  it('mysql: read-only session and transaction', async () => {
    const { spec } = await sent('mysql', 'mysql://u:p@h:3306/d', 'SELECT w();');
    expect(spec.stdin).toMatch(
      /^SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\n/u,
    );
    expect(spec.stdin).toMatch(/ROLLBACK;/u);
  });

  it('sqlite: opened read-only and without file functions', async () => {
    const { spec } = await sent('sqlite', 'C:/data/app.db', 'SELECT 1;');
    expect(spec.arguments).toEqual(['C:/data/app.db', '-safe', '-readonly', '-json']);
  });

  it('a write is not wrapped: it goes through the approval path as it did', async () => {
    const { spec, environment } = await sent(
      'postgresql',
      'postgresql://u:p@h:5432/d',
      'UPDATE t SET a = 1;',
    );
    expect(spec.stdin).not.toMatch(/READ ONLY/u);
    expect(environment?.PGOPTIONS).toBeUndefined();
  });

  it('a statement text with a dollar sign is never mangled by the wrapper', () => {
    const session = readOnlySession('postgresql');
    expect(session?.wrap('SELECT $1')).toBe('BEGIN READ ONLY;\nSELECT $1\nROLLBACK;');
  });

  it('says plainly which engines have no server-side read-only mode', () => {
    expect(readOnlySession('sqlserver')).toBeUndefined();
    expect(readOnlySession('redis')).toBeUndefined();
  });
});

describe('server-side helpers that reach outside the database are blocked before they run', () => {
  it.each([
    "SELECT lo_export(1, '/tmp/x')",
    "SELECT lo_import('/etc/passwd')",
    "SELECT dblink_exec('host=x', 'drop table t')",
    "SELECT pg_ls_dir('/')",
    "SELECT pg_read_binary_file('/etc/passwd')",
    'SELECT pg_terminate_backend(1)',
    "SELECT set_config('default_transaction_read_only', 'off', false)",
    "SELECT writefile('/tmp/x', 'y')",
    "SELECT readfile('/etc/passwd')",
    'SELECT pg_reload_conf()',
  ])('%s is not a read', (sql) => {
    expect(classifyDatabaseStatement(sql).classification).not.toBe('read');
  });

  it.each([
    'SELECT 1',
    'SELECT count(*) FROM users',
    'WITH a AS (SELECT 1) SELECT * FROM a',
    'SHOW TABLES',
  ])('%s is still a read', (sql) => {
    expect(classifyDatabaseStatement(sql).classification).toBe('read');
  });

  it.each([
    'SELECT 1; DELETE FROM t',
    'WITH d AS (DELETE FROM t RETURNING id) SELECT * FROM d',
    'EXPLAIN ANALYZE DELETE FROM t',
    "COPY (SELECT 1) TO PROGRAM 'touch /tmp/x'",
    'SELECT 1 /* ; */ ; DROP TABLE t',
    'SELECT 1 -- x\n; DELETE FROM t',
  ])('%s is not a read', (sql) => {
    expect(classifyDatabaseStatement(sql).classification).not.toBe('read');
  });
});
