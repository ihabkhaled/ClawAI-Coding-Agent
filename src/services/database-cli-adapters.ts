import { runDatabaseClient } from './database-cli-runner';
import { buildDocumentCommand } from './database-document-command';
import { buildSqlCommand } from './database-sql-command';

import type { DatabaseProfileMetadata } from './database-profile-vault';
import type { DatabaseAdapter, DatabaseRequest } from './database-workbench-service';

/**
 * SQL engines through their own command-line clients: psql (postgresql), cockroach (cockroachdb),
 * mysql (mysql, mariadb), sqlite3 (sqlite), redis-cli (redis), sqlcmd (sqlserver), sqlplus (oracle).
 * A missing client gives "The <client> client is not installed or not on PATH".
 */
export class SqlCliDatabaseAdapter implements DatabaseAdapter {
  readonly engines = [
    'postgresql',
    'mysql',
    'mariadb',
    'sqlite',
    'redis',
    'sqlserver',
    'cockroachdb',
    'oracle',
  ] as const;

  async execute(
    profile: DatabaseProfileMetadata,
    connection: string,
    request: DatabaseRequest,
    statement: string,
    signal?: AbortSignal,
  ): Promise<{ readonly output: string; readonly truncated: boolean }> {
    const command = buildSqlCommand(profile.engine, connection, request.rowLimit, statement);
    return runDatabaseClient(profile, connection, request, command, signal);
  }
}

/**
 * Document and graph engines: mongosh (mongodb), cypher-shell (neo4j), curl (elasticsearch, opensearch).
 * A missing client gives "The <client> client is not installed or not on PATH".
 */
export class DocumentCliDatabaseAdapter implements DatabaseAdapter {
  readonly engines = ['mongodb', 'elasticsearch', 'opensearch', 'neo4j'] as const;

  async execute(
    profile: DatabaseProfileMetadata,
    connection: string,
    request: DatabaseRequest,
    statement: string,
    signal?: AbortSignal,
  ): Promise<{ readonly output: string; readonly truncated: boolean }> {
    const command = buildDocumentCommand(profile, connection, request, statement);
    return runDatabaseClient(profile, connection, request, command, signal);
  }
}
