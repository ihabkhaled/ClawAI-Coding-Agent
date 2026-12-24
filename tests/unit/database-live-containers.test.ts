import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { buildSqlCommand } from '../../src/services/database-sql-command';

import type { DatabaseCliCommand } from '../../src/services/database-cli.types';

/**
 * Proof against REAL servers, run only when CLAWAI_DB_PROOF=1 and the throwaway containers named below
 * exist (made-up rows, no real data; see the t04 report). It sends exactly what the adapters build
 * (arguments, environment, standard input) to the real client inside each container and checks that
 * the SERVER refuses the write. In a normal run the whole file is skipped, and a skip is not a pass.
 */
const proof = process.env.CLAWAI_DB_PROOF === '1';
const password = 'proof-only-pw-1';

function inContainer(container: string, command: DatabaseCliCommand, stdin?: string) {
  const environment = Object.entries(command.environment).flatMap(([key, value]) => [
    '-e',
    `${key}=${value}`,
  ]);
  const result = spawnSync(
    'docker',
    ['exec', '-i', ...environment, container, command.executable, ...command.arguments],
    { input: stdin ?? command.stdin ?? '', encoding: 'utf8', timeout: 60_000 },
  );
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

function plain(
  container: string,
  executable: string,
  args: string[],
  input: string,
  env: string[] = [],
) {
  const result = spawnSync(
    'docker',
    ['exec', '-i', ...env.flatMap((entry) => ['-e', entry]), container, executable, ...args],
    { input, encoding: 'utf8', timeout: 60_000 },
  );
  return `${result.stdout}${result.stderr}`;
}

function serverRefuses(
  container: string,
  engine: 'postgresql' | 'mysql' | 'mariadb',
  url: string,
  count: () => number,
  executableOverride?: string,
) {
  const before = count();
  const sent = (statement: string): ReturnType<typeof inContainer> => {
    const command = buildSqlCommand(engine, url, 10, statement);
    return inContainer(
      container,
      executableOverride === undefined ? command : { ...command, executable: executableOverride },
    );
  };
  const read = sent('SELECT count(*) FROM t;');
  expect(read.status).toBe(0);
  expect(read.out).toContain(String(before));
  // A "read" that writes (the text classifier cannot see inside the function): the server refuses it.
  const writing = sent('SELECT w();');
  expect(writing.status).not.toBe(0);
  expect(writing.out.toLowerCase()).toMatch(/read-only|read only/u);
  expect(count()).toBe(before);
  return { sent, before };
}

describe.skipIf(!proof)('read-only sessions against real servers', () => {
  it('postgresql refuses a writing function and a stray COMMIT', () => {
    const container = 'claw-t04-pg';
    const url = `postgresql://postgres:${password}@127.0.0.1:5432/proofdb`;
    const base = buildSqlCommand('postgresql', url, 10, 'SELECT 1;');
    const count = (): number =>
      Number(
        plain(
          container,
          'psql',
          ['-U', 'postgres', '-d', 'proofdb', '-tA'],
          'SELECT count(*) FROM t;\n',
        ).trim(),
      );
    serverRefuses(container, 'postgresql', url, count);
    const before = count();
    // Stray COMMIT inside the wrapper, then a write: the session default still says read-only.
    const stray = inContainer(
      container,
      base,
      'BEGIN READ ONLY;\nCOMMIT;\nINSERT INTO t VALUES (3);\nROLLBACK;\n',
    );
    expect(stray.status).not.toBe(0);
    expect(stray.out.toLowerCase()).toContain('read-only');
    expect(count()).toBe(before);
    // Control: the same write with no session settings goes through, so the refusal above is the server's.
    const control = inContainer(
      container,
      {
        ...base,
        environment: { PGPASSWORD: password },
        arguments: base.arguments.filter(
          (a) => a !== 'ON_ERROR_STOP=1' && a !== '-v' && a !== '--quiet',
        ),
      },
      'INSERT INTO t VALUES (4);\n',
    );
    expect(control.status).toBe(0);
    expect(count()).toBe(before + 1);
    plain(container, 'psql', ['-U', 'postgres', '-d', 'proofdb'], 'DELETE FROM t WHERE a = 4;\n');
  });

  it.each([
    ['claw-t04-mysql', 'mysql', 'mysql'],
    ['claw-t04-maria', 'mariadb', 'mariadb'],
  ] as const)('%s refuses a writing function and a stray COMMIT', (container, engine, client) => {
    const url = `mysql://root:${password}@127.0.0.1:3306/proofdb`;
    const env = [`MYSQL_PWD=${password}`];
    const count = (): number =>
      Number(
        plain(container, client, ['-uroot', '-N', 'proofdb'], 'SELECT count(*) FROM t;\n', env)
          .trim()
          .split(/\s/u)
          .pop(),
      );
    serverRefuses(container, engine, url, count);
    const before = count();
    const base = buildSqlCommand(engine, url, 10, 'SELECT 1;');
    const stray = inContainer(
      container,
      base,
      'START TRANSACTION READ ONLY;\nCOMMIT;\nINSERT INTO t VALUES (3);\n',
    );
    // The wrapper's own first line makes the SESSION read-only, so the stray write is refused too.
    const sessionFirst = inContainer(
      container,
      base,
      `SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\nCOMMIT;\nINSERT INTO t VALUES (3);\n`,
    );
    expect(stray.status).toBe(0); // no session line: this one is allowed, and is the control
    expect(sessionFirst.status).not.toBe(0);
    expect(sessionFirst.out.toLowerCase()).toContain('read only');
    plain(container, client, ['-uroot', 'proofdb'], 'DELETE FROM t WHERE a = 3;\n', env);
    expect(count()).toBe(before);
  });

  it('sqlite opens the file read-only', () => {
    const container = 'claw-t04-sqlite';
    const base = buildSqlCommand('sqlite', '/tmp/proof.db', 10, 'SELECT 1;');
    expect(base.arguments).toEqual(['/tmp/proof.db', '-safe', '-readonly', '-json']);
    const read = inContainer(
      container,
      buildSqlCommand('sqlite', '/tmp/proof.db', 10, 'SELECT count(*) FROM t;'),
    );
    expect(read.status).toBe(0);
    const write = inContainer(container, base, 'INSERT INTO t VALUES (3);\n');
    expect(write.status).not.toBe(0);
    expect(write.out.toLowerCase()).toContain('readonly');
    const control = inContainer(
      container,
      { ...base, arguments: ['/tmp/proof.db', '-json'] },
      'INSERT INTO t VALUES (4);\n',
    );
    expect(control.status).toBe(0);
    const shell = inContainer(container, base, '.shell id\n');
    expect(shell.out.toLowerCase()).toMatch(/unsafe|not available|safe mode|unknown/u);
  });

  it('redis has no read-only mode: a write goes straight through, so every statement is asked first', () => {
    const container = 'claw-t04-redis';
    const base = buildSqlCommand('redis', 'redis://127.0.0.1:6379/0', 10, 'SET proof 1');
    const result = inContainer(container, { ...base, environment: {} });
    expect(result.status).toBe(0);
    expect(result.out).toContain('OK');
  });
});
