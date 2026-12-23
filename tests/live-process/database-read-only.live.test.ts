import { execFileSync, spawnSync } from 'node:child_process';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readOnlySession } from '../../src/services/database-read-only-session';

/**
 * Proof on throwaway containers that the read-only session really stops a write the first-word check
 * lets through (a function that writes). Needs Docker; starts and removes its own containers.
 * Run: npm run test:live-process -- tests/live-process/database-read-only.live.test.ts
 */
const docker = (arguments_: string[], input?: string) =>
  spawnSync('docker', arguments_, { input, encoding: 'utf8' });
const available = spawnSync('docker', ['version']).status === 0;

function waitFor(check: () => boolean, tries = 60): void {
  for (let index = 0; index < tries; index += 1) {
    if (check()) return;
    spawnSync('docker', ['version'], { timeout: 2000 });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
  throw new Error('container did not start');
}

describe.skipIf(!available)('postgresql 18', () => {
  const name = `claw-e3-pg-${String(process.pid)}`;
  const psql = (sql: string, readOnly: boolean) => {
    const session = readOnlySession('postgresql');
    const flags = readOnly ? (session?.arguments ?? []) : [];
    const env = readOnly
      ? Object.entries(session?.environment ?? {}).flatMap(([k, v]) => ['-e', `${k}=${v}`])
      : [];
    return docker(
      ['exec', '-i', ...env, name, 'psql', '-U', 'postgres', '--no-psqlrc', '--csv', ...flags],
      readOnly ? (session?.wrap(sql) ?? sql) : sql,
    );
  };
  beforeAll(() => {
    execFileSync('docker', [
      'run',
      '-d',
      '--name',
      name,
      '-e',
      'POSTGRES_HOST_AUTH_METHOD=trust',
      'postgres:18-alpine',
    ]);
    waitFor(() => docker(['exec', name, 'pg_isready', '-U', 'postgres']).status === 0);
    waitFor(() => psql('SELECT 1;', false).status === 0);
    psql(
      "CREATE TABLE log(x int); CREATE FUNCTION w() RETURNS int LANGUAGE sql AS 'INSERT INTO log VALUES (1) RETURNING 1';",
      false,
    );
  }, 180_000);
  afterAll(() => {
    docker(['rm', '-f', name]);
  });
  const rows = () => psql('SELECT count(*) FROM log;', false).stdout;

  it('without the session a function write gets through (the gap)', () => {
    psql('SELECT w();', false);
    expect(rows()).toContain('1');
  });
  it('with the session the same call is refused and nothing changes', () => {
    const before = rows();
    const result = psql('SELECT w();', true);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/read-only transaction/u);
    expect(rows()).toBe(before);
  });
  it('a COMMIT then a write in one text still cannot write', () => {
    const before = rows();
    psql('SELECT 1; COMMIT; DELETE FROM log;', true);
    expect(rows()).toBe(before);
  });
});

describe.skipIf(!available)('mysql 9', () => {
  const name = `claw-e3-my-${String(process.pid)}`;
  const mysql = (sql: string, readOnly: boolean) =>
    docker(
      ['exec', '-i', name, 'mysql', '-uroot', '--batch', '--raw', 'd'],
      readOnly ? (readOnlySession('mysql')?.wrap(sql) ?? sql) : sql,
    );
  beforeAll(() => {
    execFileSync('docker', [
      'run',
      '-d',
      '--name',
      name,
      '-e',
      'MYSQL_ALLOW_EMPTY_PASSWORD=1',
      'mysql:9',
    ]);
    waitFor(
      () =>
        docker(['exec', name, 'mysql', '-uroot', '-e', 'CREATE DATABASE IF NOT EXISTS d'])
          .status === 0,
      90,
    );
    mysql(
      'SET GLOBAL log_bin_trust_function_creators=1;\nCREATE TABLE log(x int);\nDELIMITER //\nCREATE FUNCTION w() RETURNS int MODIFIES SQL DATA BEGIN INSERT INTO log VALUES (7); RETURN 1; END//\nDELIMITER ;\n',
      false,
    );
  }, 240_000);
  afterAll(() => {
    docker(['rm', '-f', name]);
  });
  const rows = () => mysql('SELECT count(*) FROM log;', false).stdout;

  it('without the session a function write gets through (the gap)', () => {
    mysql('SELECT w();', false);
    expect(rows()).toContain('1');
  });
  it('with the session the same call is refused and nothing changes', () => {
    const before = rows();
    const result = mysql('SELECT w();', true);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/READ ONLY transaction/u);
    expect(rows()).toBe(before);
  });
});

describe.skipIf(!available)('sqlite file', () => {
  it('without the flags writefile() writes a file, with them it is refused', () => {
    const flags = (readOnlySession('sqlite')?.arguments ?? []).join(' ');
    const script = [
      'apk add --no-cache sqlite >/dev/null 2>&1',
      'cd /tmp',
      "sqlite3 d.db 'CREATE TABLE t(a); INSERT INTO t VALUES (1);'",
      "sqlite3 d.db \"SELECT writefile('/tmp/open','x');\" >/dev/null; test -f /tmp/open && echo OPEN_WROTE",
      `sqlite3 ${flags} d.db "SELECT writefile('/tmp/safe','x');" 2>&1 </dev/null; test -f /tmp/safe && echo SAFE_WROTE`,
      `sqlite3 ${flags} d.db 'DELETE FROM t;' 2>&1`,
      "sqlite3 d.db 'SELECT count(*) FROM t;'",
    ].join('\n');
    const result = docker(['run', '--rm', 'alpine', 'sh', '-c', script], '');
    expect(result.stdout).toContain('OPEN_WROTE');
    expect(result.stdout).toMatch(/safe mode/u);
    expect(result.stdout).not.toContain('SAFE_WROTE');
    expect(result.stdout).toMatch(/readonly/u);
    expect(result.stdout.trim().endsWith('1')).toBe(true);
  }, 120_000);
});
