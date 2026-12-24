import { z } from 'zod';

import { INVALID_CONNECTION_MESSAGE, parseDatabaseConnection } from './database-connection';

import type { DatabaseCliCommand } from './database-cli.types';
import type { DatabaseProfileMetadata } from './database-profile-vault';
import type { DatabaseRequest } from './database-workbench-service';

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(INVALID_CONNECTION_MESSAGE);
  }
}

/**
 * The client binary and what it is sent for a document or graph engine.
 *
 * Clients needed: mongosh (mongodb), cypher-shell (neo4j), curl (elasticsearch, opensearch).
 * None of these has a server-side read-only mode the client can ask for, so the workbench asks the user
 * about every statement. Credentials go in the environment or on standard input, never in the arguments.
 */
export function buildDocumentCommand(
  profile: DatabaseProfileMetadata,
  connection: string,
  request: Pick<DatabaseRequest, 'operation' | 'rowLimit'>,
  statement: string,
): DatabaseCliCommand {
  if (profile.engine === 'mongodb') return mongoCommand(connection, request, statement);
  if (profile.engine === 'elasticsearch' || profile.engine === 'opensearch')
    return searchCommand(connection, request, statement);
  const url = parseDatabaseConnection(connection);
  return {
    executable: 'cypher-shell',
    arguments: ['--format', 'plain'],
    environment: {
      NEO4J_ADDRESS: `${url.protocol}//${url.host}`,
      NEO4J_USERNAME: decoded(url.username),
      NEO4J_PASSWORD: decoded(url.password),
    },
    stdin: `${statement}\n`,
  };
}

function mongoCommand(
  connection: string,
  request: Pick<DatabaseRequest, 'rowLimit'>,
  statement: string,
): DatabaseCliCommand {
  const url = parseDatabaseConnection(connection);
  const database = decoded(url.pathname.replace(/^\//u, ''));
  const command: unknown = JSON.parse(statement);
  const bounded = z.record(z.string(), z.unknown()).parse(command);
  if ('find' in bounded && bounded.limit === undefined) bounded.limit = request.rowLimit;
  const script =
    'const c=new Mongo(process.env.CLAWAI_MONGODB_URI);const d=c.getDB(process.env.CLAWAI_MONGODB_DATABASE);print(EJSON.stringify(d.runCommand(EJSON.parse(process.env.CLAWAI_MONGODB_COMMAND))));';
  return {
    executable: 'mongosh',
    arguments: ['--quiet', '--nodb', '--eval', script],
    environment: {
      CLAWAI_MONGODB_URI: connection,
      CLAWAI_MONGODB_DATABASE: database,
      CLAWAI_MONGODB_COMMAND: JSON.stringify(bounded),
    },
  };
}

function searchCommand(
  connection: string,
  request: Pick<DatabaseRequest, 'operation'>,
  statement: string,
): DatabaseCliCommand {
  const url = parseDatabaseConnection(connection);
  const endpoint = request.operation === 'introspect' ? '_mapping' : '_search';
  const cleanOrigin = `${url.protocol}//${url.host}/${endpoint}`;
  const escape = (value: string): string =>
    value
      .replaceAll('\\', '\\\\')
      .replaceAll('"', '\\"')
      .replaceAll('\n', '\\n')
      .replaceAll('\r', '\\r');
  const config = [
    `url = "${escape(cleanOrigin)}"`,
    'request = "POST"',
    'header = "Content-Type: application/json"',
    `user = "${escape(`${decoded(url.username)}:${decoded(url.password)}`)}"`,
    `data = "${escape(statement)}"`,
  ].join('\n');
  return {
    executable: 'curl',
    arguments: ['--silent', '--show-error', '--fail', '--config', '-'],
    environment: {},
    stdin: config,
  };
}
