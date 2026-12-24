import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runCommandSpec } from '../../src/infrastructure/bounded-command-runner';
import { DATABASE_ENGINE_CLIENTS } from '../../src/services/database-engine-clients.constants';
import { readOnlySession } from '../../src/services/database-read-only-session';
import {
  DocumentCliDatabaseAdapter,
  SqlCliDatabaseAdapter,
} from '../../src/services/database-workbench-service';

import type { DatabaseProfileMetadata } from '../../src/services/database-profile-vault';
import type { DatabaseRequest } from '../../src/services/database-workbench-service';

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({
  runCommandSpec: vi.fn(async () => ({ exitCode: 0, stdout: 'ok', stderr: '', truncated: false })),
}));

type Engine = DatabaseProfileMetadata['engine'];
const password = 'Tr0ub4dor-pw';
const user = 'reporter';
const request: DatabaseRequest = {
  profileId: 'profile-00000001',
  operation: 'query',
  statement: 'x',
  rowLimit: 10,
  timeoutMs: 1000,
  outputLimitBytes: 4096,
  backupAcknowledged: false,
};
const profile = (engine: Engine): DatabaseProfileMetadata => ({
  profileId: 'profile-00000001',
  label: 'x',
  engine,
  environment: 'development',
  hostLabel: 'h',
  databaseLabel: 'd',
});
async function failureOf(attempt: Promise<unknown>): Promise<Error> {
  try {
    await attempt;
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('the call did not fail');
}

const urlFor = (scheme: string): string => `${scheme}://${user}:${password}@db.internal:1234/appdb`;

const sqlCases: readonly (readonly [Engine, string, string, string])[] = [
  ['postgresql', urlFor('postgresql'), 'SELECT 1;', 'psql'],
  ['cockroachdb', urlFor('postgresql'), 'SELECT 1;', 'cockroach'],
  ['mysql', urlFor('mysql'), 'SELECT 1;', 'mysql'],
  ['mariadb', urlFor('mariadb'), 'SELECT 1;', 'mariadb'],
  ['oracle', urlFor('oracle'), 'SELECT 1 FROM dual;', 'sqlplus'],
  ['redis', urlFor('redis'), 'GET k', 'redis-cli'],
  ['sqlserver', urlFor('sqlserver'), 'SELECT 1;', 'sqlcmd'],
];

async function sent(
  adapter: SqlCliDatabaseAdapter | DocumentCliDatabaseAdapter,
  engine: Engine,
  url: string,
  statement: string,
) {
  vi.mocked(runCommandSpec).mockClear();
  await adapter.execute(profile(engine), url, request, statement);
  const call = vi.mocked(runCommandSpec).mock.lastCall;
  if (call === undefined) throw new Error('nothing was sent');
  return {
    spec: call[0] as { executable: string; arguments: string[]; stdin?: string },
    environment: call[3] ?? {},
  };
}

describe('database clients', () => {
  beforeEach(() => vi.mocked(runCommandSpec).mockClear());

  it.each(sqlCases)(
    '%s: the client is named and no secret is in the arguments',
    async (engine, url, statement, client) => {
      const { spec } = await sent(new SqlCliDatabaseAdapter(), engine, url, statement);
      expect(spec.executable).toBe(client);
      expect(DATABASE_ENGINE_CLIENTS[engine].client).toBe(client);
      expect(JSON.stringify(spec.arguments)).not.toContain(password);
    },
  );

  it('the table says "server" exactly where readOnlySession exists', () => {
    for (const [engine, entry] of Object.entries(DATABASE_ENGINE_CLIENTS))
      expect(entry.readOnlyMode, engine).toBe(
        readOnlySession(engine as Engine) === undefined ? 'none' : 'server',
      );
  });

  it.each([
    [
      'postgresql',
      'BEGIN READ ONLY;\nSELECT * FROM (SELECT 1) AS claw_bounded LIMIT 10;\nROLLBACK;',
    ],
    ['cockroachdb', 'SET default_transaction_read_only = on;\nBEGIN READ ONLY;\n'],
    ['mysql', 'SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\n'],
    ['mariadb', 'SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\n'],
    [
      'oracle',
      'SET TRANSACTION READ ONLY;\nSELECT * FROM (SELECT 1) claw_bounded FETCH FIRST 10 ROWS ONLY;\nROLLBACK;',
    ],
  ] as const)(
    '%s: a read reaches the client inside its read-only session',
    async (engine, expected) => {
      const url = engine === 'oracle' ? urlFor('oracle') : urlFor('postgresql');
      const { spec } = await sent(new SqlCliDatabaseAdapter(), engine, url, 'SELECT 1;');
      expect(spec.stdin).toContain(expected);
      expect(spec.stdin?.indexOf('READ ONLY')).toBeGreaterThanOrEqual(0);
    },
  );

  it('postgresql also sets the session default, so a stray COMMIT cannot open a writable transaction', async () => {
    const { spec, environment } = await sent(
      new SqlCliDatabaseAdapter(),
      'postgresql',
      urlFor('postgresql'),
      'SELECT 1;',
    );
    expect(environment.PGOPTIONS).toBe('-c default_transaction_read_only=on');
    expect(spec.arguments).toContain('ON_ERROR_STOP=1');
    expect(environment.PGPASSWORD).toBe(password);
  });

  it('sqlite: opens the file read-only and without file functions', async () => {
    const { spec } = await sent(
      new SqlCliDatabaseAdapter(),
      'sqlite',
      'C:/data/app.db',
      'SELECT 1;',
    );
    expect(spec.arguments).toEqual(['C:/data/app.db', '-safe', '-readonly', '-json']);
    await expect(
      new SqlCliDatabaseAdapter().execute(profile('sqlite'), '-init', request, 'SELECT 1;'),
    ).rejects.toThrow('Database connection string is invalid');
  });

  it('oracle: the connect line is built here, on standard input only, never in the arguments', async () => {
    const { spec, environment } = await sent(
      new SqlCliDatabaseAdapter(),
      'oracle',
      urlFor('oracle'),
      'SELECT 1 FROM dual;',
    );
    expect(spec.arguments).toEqual(['-S', '/nolog']);
    expect(JSON.stringify(spec.arguments)).not.toContain(password);
    expect(JSON.stringify(environment)).not.toContain(password);
    expect(spec.stdin).toContain(`connect ${user}/"${password}"@//db.internal:1234/appdb\n`);
    expect(spec.stdin).not.toContain('$CLAWAI_ORACLE_CONNECTION');
  });

  it.each([
    'oracle://u:p%22x@h:1521/svc',
    'oracle://u:p%0Ax@h:1521/svc',
    'oracle://u%0A:p@h:1521/svc',
    'oracle://u:p@h:1521/svc%0Adrop',
  ])('oracle: a connection that could end the connect line is refused (%s)', async (url) => {
    await expect(
      new SqlCliDatabaseAdapter().execute(profile('oracle'), url, request, 'SELECT 1 FROM dual;'),
    ).rejects.toThrow('Database connection string is invalid');
  });

  it('a broken connection string gives a fixed message that never echoes it', async () => {
    const broken = `not a url with ${password}`;
    for (const adapter of [new SqlCliDatabaseAdapter(), new DocumentCliDatabaseAdapter()]) {
      const engine: Engine = adapter instanceof SqlCliDatabaseAdapter ? 'postgresql' : 'neo4j';
      const failure = await failureOf(
        adapter.execute(profile(engine), broken, request, 'SELECT 1;'),
      );
      expect(failure.message).toBe('Database connection string is invalid');
    }
  });

  it('document engines: credentials stay in the environment or on standard input', async () => {
    const mongo = await sent(
      new DocumentCliDatabaseAdapter(),
      'mongodb',
      urlFor('mongodb'),
      '{"find":"u"}',
    );
    expect(mongo.spec.executable).toBe('mongosh');
    expect(JSON.stringify(mongo.spec.arguments)).not.toContain(password);
    const neo = await sent(
      new DocumentCliDatabaseAdapter(),
      'neo4j',
      urlFor('neo4j'),
      'MATCH (n) RETURN n',
    );
    expect(neo.spec.executable).toBe('cypher-shell');
    expect(JSON.stringify(neo.spec.arguments)).not.toContain(password);
    const search = await sent(
      new DocumentCliDatabaseAdapter(),
      'elasticsearch',
      urlFor('https'),
      '{"query":{}}',
    );
    expect(search.spec.executable).toBe('curl');
    expect(JSON.stringify(search.spec.arguments)).not.toContain(password);
  });

  it('a client that is not installed gives a plain message naming the program', async () => {
    for (const [engine, url, statement, client] of sqlCases) {
      const missing = new Error(`Executable was not found: ${client}`);
      // mariadb falls back to mysql, so both names are missing here.
      vi.mocked(runCommandSpec).mockRejectedValueOnce(missing);
      if (engine === 'mariadb') vi.mocked(runCommandSpec).mockRejectedValueOnce(missing);
      await expect(
        new SqlCliDatabaseAdapter().execute(profile(engine), url, request, statement),
      ).rejects.toThrow(`The ${client} client is not installed or not on PATH`);
    }
    const enoent = Object.assign(new Error('spawn mongosh ENOENT'), { code: 'ENOENT' });
    vi.mocked(runCommandSpec).mockRejectedValueOnce(enoent);
    await expect(
      new DocumentCliDatabaseAdapter().execute(
        profile('mongodb'),
        urlFor('mongodb'),
        request,
        '{"find":"u"}',
      ),
    ).rejects.toThrow('The mongosh client is not installed or not on PATH');
  });

  it('mariadb uses the mysql client when only that one is installed', async () => {
    vi.mocked(runCommandSpec).mockRejectedValueOnce(new Error('Executable was not found: mariadb'));
    await new SqlCliDatabaseAdapter().execute(
      profile('mariadb'),
      urlFor('mariadb'),
      request,
      'SELECT 1;',
    );
    const names = vi
      .mocked(runCommandSpec)
      .mock.calls.slice(-2)
      .map((call) => (call[0] as { executable: string }).executable);
    expect(names).toEqual(['mariadb', 'mysql']);
  });

  it('a client failure never carries the connection, password or user name', async () => {
    vi.mocked(runCommandSpec).mockResolvedValueOnce({
      exitCode: 1,
      stdout: '',
      stderr: `FATAL: password authentication failed for user "${user}" with ${password} at ${urlFor('postgresql')}`,
      truncated: false,
    } as never);
    const failure = await failureOf(
      new SqlCliDatabaseAdapter().execute(
        profile('postgresql'),
        urlFor('postgresql'),
        request,
        'SELECT 1;',
      ),
    );
    expect(failure.message).toContain('authentication failed');
    for (const secret of [password, user, 'db.internal:1234'])
      expect(failure.message).not.toContain(secret);
  });

  it('an error thrown while starting the client is cleaned the same way', async () => {
    vi.mocked(runCommandSpec).mockRejectedValueOnce(
      new Error(`boom ${urlFor('mysql')} ${password}`),
    );
    const failure = await failureOf(
      new SqlCliDatabaseAdapter().execute(profile('mysql'), urlFor('mysql'), request, 'SELECT 1;'),
    );
    expect(failure.message).not.toContain(password);
  });
});
