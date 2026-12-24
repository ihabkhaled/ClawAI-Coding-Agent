import { redactConnectionSecrets } from '../core/database-secret-redaction';

import { DATABASE_ENGINE_CLIENTS } from './database-engine-clients.constants';

import type { DatabaseProfileMetadata } from './database-profile-vault';

export const INVALID_CONNECTION_MESSAGE = 'Database connection string is invalid';

/** Parses a saved connection; the failure says nothing about the string, because the URL error repeats it. */
export function parseDatabaseConnection(connection: string): URL {
  try {
    return new URL(connection);
  } catch {
    throw new Error(INVALID_CONNECTION_MESSAGE);
  }
}

/** The text of a client's failure with the connection's secrets removed. */
export function safeClientError(
  engine: DatabaseProfileMetadata['engine'],
  connection: string,
  detail: string,
): Error {
  const cleaned = redactConnectionSecrets(detail, connection, { includeUser: true }).trim();
  return new Error(cleaned.length > 0 ? cleaned : `Database CLI failed (${engine})`);
}

/** A clear message for a client that is not installed; it names the program, never the connection. */
export function missingClientError(engine: DatabaseProfileMetadata['engine']): Error {
  const { client } = DATABASE_ENGINE_CLIENTS[engine];
  return new Error(`The ${client} client is not installed or not on PATH`);
}

/** True when the runner could not start the program at all. */
export function isMissingProgram(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'ENOENT' || error.message.startsWith('Executable was not found');
}
