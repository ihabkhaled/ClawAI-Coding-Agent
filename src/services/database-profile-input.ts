import path from 'node:path';

import { hasControlCharacter } from '../core/control-characters';

import type { DatabaseProfileMetadata } from './database-profile-vault';

type Engine = DatabaseProfileMetadata['engine'];

/** The URL schemes a connection string of each engine may start with; SQLite is a file path instead. */
export const DATABASE_ENGINE_SCHEMES: Readonly<
  Record<Exclude<Engine, 'sqlite'>, readonly string[]>
> = {
  postgresql: ['postgresql', 'postgres'],
  cockroachdb: ['postgresql', 'postgres', 'cockroachdb'],
  mysql: ['mysql'],
  mariadb: ['mariadb', 'mysql'],
  mongodb: ['mongodb', 'mongodb+srv'],
  redis: ['redis', 'rediss'],
  sqlserver: ['sqlserver', 'mssql'],
  oracle: ['oracle'],
  elasticsearch: ['https', 'http'],
  opensearch: ['https', 'http'],
  neo4j: ['neo4j', 'neo4j+s', 'neo4j+ssc', 'bolt', 'bolt+s', 'bolt+ssc'],
};

/** Why a typed value is refused. Never contains the value, because it may hold a password. */
export type DatabaseInputProblem = 'empty' | 'scheme' | 'invalid' | 'path';

const MAX_CONNECTION_LENGTH = 16_384;

/** `undefined` when the typed value is usable for the engine; otherwise the reason, with no echo. */
export function connectionProblem(
  engine: Engine,
  value: string,
  isFile: (candidate: string) => boolean,
): DatabaseInputProblem | undefined {
  const text = value.trim();
  if (text.length === 0) return 'empty';
  if (text.length > MAX_CONNECTION_LENGTH || hasControlCharacter(text)) return 'invalid';
  if (engine === 'sqlite') return text.startsWith('-') || !isFile(text) ? 'path' : undefined;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return 'invalid';
  }
  if (!DATABASE_ENGINE_SCHEMES[engine].includes(url.protocol.replace(/:$/u, ''))) return 'scheme';
  return url.hostname.length === 0 ? 'invalid' : undefined;
}

/** Labels for the profile list, from the host and database name only: never user, password or query. */
export function profileLabels(
  engine: Engine,
  connection: string,
): { readonly hostLabel: string; readonly databaseLabel: string } {
  const text = connection.trim();
  if (engine === 'sqlite')
    return { hostLabel: 'local file', databaseLabel: path.basename(text).slice(0, 200) || 'file' };
  const url = new URL(text);
  let database = url.pathname.replace(/^\/+/u, '');
  try {
    database = decodeURIComponent(database);
  } catch {
    // keep the raw path text
  }
  return {
    hostLabel: (url.host || url.hostname).slice(0, 200),
    databaseLabel: (database || 'default').slice(0, 200),
  };
}
