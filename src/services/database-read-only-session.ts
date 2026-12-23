import type { DatabaseProfileMetadata } from './database-profile-vault';

type Engine = DatabaseProfileMetadata['engine'];

export interface ReadOnlySession {
  /** Extra command line arguments the engine's client needs for a read-only session. */
  readonly arguments: readonly string[];
  /** Extra environment for the client process. */
  readonly environment: Readonly<Record<string, string>>;
  /** Wraps the statement so the server itself refuses any change. */
  readonly wrap: (statement: string) => string;
}

/**
 * What the server is told so that a statement we read as "read" cannot change anything even when the
 * reading was wrong (a function that writes, a lookalike verb). The first word of a statement is only a
 * guess; the server's own read-only mode is the guarantee. An engine with no such mode returns undefined.
 */
export function readOnlySession(engine: Engine): ReadOnlySession | undefined {
  if (engine === 'postgresql')
    return {
      // The session default also covers anything sent after a stray COMMIT.
      arguments: ['--quiet', '-v', 'ON_ERROR_STOP=1'],
      environment: { PGOPTIONS: '-c default_transaction_read_only=on' },
      wrap: (statement) => `BEGIN READ ONLY;\n${statement}\nROLLBACK;`,
    };
  if (engine === 'cockroachdb')
    return {
      arguments: [],
      environment: {},
      wrap: (statement) =>
        `SET default_transaction_read_only = on;\nBEGIN READ ONLY;\n${statement}\nROLLBACK;`,
    };
  if (engine === 'mysql' || engine === 'mariadb')
    return {
      arguments: [],
      environment: {},
      wrap: (statement) =>
        `SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\n${statement}\nROLLBACK;`,
    };
  if (engine === 'oracle')
    return {
      arguments: [],
      environment: {},
      wrap: (statement) => `SET TRANSACTION READ ONLY;\n${statement}\nROLLBACK;`,
    };
  // `-readonly` opens the file read-only; `-safe` removes writefile(), readfile() and the shell dot-commands.
  if (engine === 'sqlite')
    return { arguments: ['-safe', '-readonly'], environment: {}, wrap: (statement) => statement };
  return undefined;
}
