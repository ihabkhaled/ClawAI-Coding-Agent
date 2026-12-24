import { redactConnectionSecrets } from '../core/database-secret-redaction';
import { runCommandSpec } from '../infrastructure/bounded-command-runner';

import { isMissingProgram, missingClientError, safeClientError } from './database-connection';

import type { DatabaseCliCommand } from './database-cli.types';
import type { DatabaseProfileMetadata } from './database-profile-vault';
import type { DatabaseRequest } from './database-workbench-service';

/**
 * Runs one database client. The connection never goes on the command line (the caller puts it in the
 * environment or on standard input), a missing program gets a plain message, and anything the client
 * prints has the connection's secrets removed before it can reach an error or the model.
 */
export async function runDatabaseClient(
  profile: DatabaseProfileMetadata,
  connection: string,
  request: DatabaseRequest,
  command: DatabaseCliCommand,
  signal?: AbortSignal,
): Promise<{ readonly output: string; readonly truncated: boolean }> {
  let result: Awaited<ReturnType<typeof runCommandSpec>> | undefined;
  const names = [command.executable, ...(command.fallbackExecutables ?? [])];
  for (const executable of names) {
    try {
      result = await runCommandSpec(
        {
          executable,
          arguments: [...command.arguments],
          cwdRootKey: 'database-profile',
          cwd: '.',
          environment: {},
          timeoutMs: request.timeoutMs,
          outputLimitBytes: request.outputLimitBytes,
          expectedEffect: 'local-mutation',
          targetId: `database:${profile.profileId}`,
          elevation: false,
          ...(command.stdin === undefined ? {} : { stdin: command.stdin }),
        },
        process.cwd(),
        signal,
        { ...command.environment },
      );
      break;
    } catch (error) {
      if (isMissingProgram(error)) continue;
      throw safeClientError(
        profile.engine,
        connection,
        error instanceof Error ? error.message : 'Database CLI failed',
      );
    }
  }
  if (result === undefined) throw missingClientError(profile.engine);
  if (result.exitCode !== 0) throw safeClientError(profile.engine, connection, result.stderr);
  return {
    output: redactConnectionSecrets(result.stdout, connection),
    truncated: result.truncated,
  };
}
