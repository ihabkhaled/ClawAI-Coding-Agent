import { hasControlCharacter } from '../core/control-characters';
import { classifyDatabaseStatement } from '../core/database-statement-policy';

import { INVALID_CONNECTION_MESSAGE, parseDatabaseConnection } from './database-connection';
import { readOnlySession } from './database-read-only-session';

import type { DatabaseCliCommand } from './database-cli.types';
import type { DatabaseProfileMetadata } from './database-profile-vault';

type Engine = DatabaseProfileMetadata['engine'];

/** A SELECT or WITH read is wrapped in a row limit so a huge table cannot flood the answer. */
export function boundedRead(engine: Engine, statement: string, rowLimit: number): string {
  if (classifyDatabaseStatement(statement).classification !== 'read') return statement;
  const body = statement.replace(/;\s*$/u, '');
  if (!/^\s*(?:SELECT|WITH)\b/iu.test(body)) return statement;
  if (engine === 'sqlserver')
    return `SELECT TOP ${String(rowLimit)} * FROM (${body}) AS claw_bounded;`;
  if (engine === 'oracle')
    return `SELECT * FROM (${body}) claw_bounded FETCH FIRST ${String(rowLimit)} ROWS ONLY;`;
  return `SELECT * FROM (${body}) AS claw_bounded LIMIT ${String(rowLimit)};`;
}

/**
 * The client binary and what it is sent for one statement.
 *
 * Clients needed: psql (postgresql), cockroach (cockroachdb), mysql (mysql), mariadb or else mysql
 * (mariadb), sqlite3 (sqlite),
 * redis-cli (redis), sqlcmd (sqlserver), sqlplus (oracle). The password goes in the environment or on
 * standard input, never in the argument list. A read is wrapped in the engine's own read-only session.
 */
export function buildSqlCommand(
  engine: Engine,
  connection: string,
  rowLimit: number,
  statement: string,
): DatabaseCliCommand {
  const isRead = classifyDatabaseStatement(statement).classification === 'read';
  const session = isRead ? readOnlySession(engine) : undefined;
  const bounded = boundedRead(engine, statement, rowLimit);
  const body = session === undefined ? bounded : session.wrap(bounded);
  const sessionArguments = session?.arguments ?? [];
  const sessionEnvironment = session?.environment ?? {};
  if (engine === 'sqlite') {
    if (connection.startsWith('-')) throw new Error(INVALID_CONNECTION_MESSAGE);
    return {
      executable: 'sqlite3',
      arguments: [connection, ...sessionArguments, '-json'],
      environment: {},
      stdin: `${body}\n`,
    };
  }
  const command = networkCommand(engine, connection, body);
  return {
    ...command,
    arguments: [...command.arguments, ...sessionArguments],
    environment: { ...command.environment, ...sessionEnvironment },
  };
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(INVALID_CONNECTION_MESSAGE);
  }
}

interface ConnectionParts {
  readonly url: URL;
  readonly user: string;
  readonly password: string;
  readonly database: string;
}

type EngineBuilder = (parts: ConnectionParts, body: string) => DatabaseCliCommand;

const builders: Partial<Record<Engine, EngineBuilder>> = {
  postgresql: ({ url, user, password, database }, body) => ({
    executable: 'psql',
    arguments: [
      '--no-psqlrc',
      '--csv',
      '--host',
      url.hostname,
      '--port',
      url.port || '5432',
      '--username',
      user,
      '--dbname',
      database,
    ],
    environment: { PGPASSWORD: password },
    stdin: `${body}\n`,
  }),
  cockroachdb: ({ url, user, password, database }, body) => ({
    executable: 'cockroach',
    arguments: [
      'sql',
      '--url',
      `${url.protocol}//${encodeURIComponent(user)}@${url.host}/${database}`,
    ],
    environment: { PGPASSWORD: password },
    stdin: `${body}\n`,
  }),
  mysql: ({ url, user, password, database }, body) => ({
    executable: 'mysql',
    arguments: [
      '--batch',
      '--raw',
      '--host',
      url.hostname,
      '--port',
      url.port || '3306',
      '--user',
      user,
      database,
    ],
    environment: { MYSQL_PWD: password },
    stdin: `${body}\n`,
  }),
  redis: ({ url, user, password, database }, body) => ({
    executable: 'redis-cli',
    // redis-cli takes -h and -p; it has no --host or --port.
    arguments: [
      '-h',
      url.hostname,
      '-p',
      url.port || '6379',
      '--raw',
      ...(url.protocol === 'rediss:' ? ['--tls'] : []),
      ...(user.length > 0 ? ['--user', user] : []),
      ...(/^\d+$/u.test(database) ? ['-n', database] : []),
    ],
    environment: { REDISCLI_AUTH: password },
    stdin: `${body}\n`,
  }),
  sqlserver: ({ url, user, password, database }, body) => ({
    executable: 'sqlcmd',
    arguments: ['-S', `${url.hostname},${url.port || '1433'}`, '-U', user, '-d', database],
    environment: { SQLCMDPASSWORD: password },
    stdin: `${body}\nGO\n`,
  }),
  oracle: oracleCommand,
};

function networkCommand(engine: Engine, connection: string, body: string): DatabaseCliCommand {
  const url = parseDatabaseConnection(connection);
  const database = decoded(url.pathname.replace(/^\//u, ''));
  const user = decoded(url.username);
  const password = decoded(url.password);
  // A name that starts with a dash would be read by the client as an option of its own.
  if (database.startsWith('-') || user.startsWith('-')) throw new Error(INVALID_CONNECTION_MESSAGE);
  const build = builders[engine === 'mariadb' ? 'mysql' : engine];
  if (build === undefined) throw new Error(INVALID_CONNECTION_MESSAGE);
  const command = build({ url, user, password, database }, body);
  // Current MariaDB packages ship `mariadb` only; older ones and MySQL ship `mysql`.
  return engine === 'mariadb'
    ? { ...command, executable: 'mariadb', fallbackExecutables: ['mysql'] }
    : command;
}

/** sqlplus does not expand `$NAME`, so the connect line is built here and sent on standard input only. */
function oracleCommand(
  { url, user, password, database }: ConnectionParts,
  body: string,
): DatabaseCliCommand {
  // A line break or a quote in these would end the connect line and start another command.
  if (hasControlCharacter(`${user}${password}${database}`))
    throw new Error(INVALID_CONNECTION_MESSAGE);
  if (/[\s"'/@\\]/u.test(user) || password.includes('"') || /[\s"]/u.test(database))
    throw new Error(INVALID_CONNECTION_MESSAGE);
  const target = `//${url.hostname}:${url.port || '1521'}/${database}`;
  return {
    executable: 'sqlplus',
    arguments: ['-S', '/nolog'],
    environment: {},
    stdin: `WHENEVER SQLERROR EXIT SQL.SQLCODE\nconnect ${user}/"${password}"@${target}\n${body}\nexit\n`,
  };
}
