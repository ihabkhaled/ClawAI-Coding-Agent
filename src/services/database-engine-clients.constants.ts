import type { DatabaseProfileMetadata } from './database-profile-vault';

type Engine = DatabaseProfileMetadata['engine'];

/**
 * The command-line client each engine needs, and whether that client can ask the SERVER to refuse
 * changes ('server') or not ('none'). With 'none' every statement, even a read, needs the user's
 * approval, because the only thing left to tell a read from a write is our own reading of the text.
 * A test derives the second column from `readOnlySession`, so this table cannot disagree with the code.
 */
export const DATABASE_ENGINE_CLIENTS: Readonly<
  Record<Engine, { readonly client: string; readonly readOnlyMode: 'server' | 'none' }>
> = {
  postgresql: { client: 'psql', readOnlyMode: 'server' },
  cockroachdb: { client: 'cockroach', readOnlyMode: 'server' },
  mysql: { client: 'mysql', readOnlyMode: 'server' },
  mariadb: { client: 'mariadb', readOnlyMode: 'server' },
  sqlite: { client: 'sqlite3', readOnlyMode: 'server' },
  oracle: { client: 'sqlplus', readOnlyMode: 'server' },
  redis: { client: 'redis-cli', readOnlyMode: 'none' },
  sqlserver: { client: 'sqlcmd', readOnlyMode: 'none' },
  mongodb: { client: 'mongosh', readOnlyMode: 'none' },
  neo4j: { client: 'cypher-shell', readOnlyMode: 'none' },
  elasticsearch: { client: 'curl', readOnlyMode: 'none' },
  opensearch: { client: 'curl', readOnlyMode: 'none' },
};

/** Said to the model, and shown on the approval card, when the engine has no read-only mode. */
export const NO_READ_ONLY_MODE_REASON = 'no-read-only-mode';
