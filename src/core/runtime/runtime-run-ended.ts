import { RUNTIME_RUN_ENDED_REFUSAL_PATTERN } from './runtime-terminal-events.constants';

/**
 * Whether a command was refused (409) only because the run has already ended.
 * Both clients put the server's words where this reads them: the editor in the
 * message, the headless client in `detail`.
 */
export function isRunEndedRefusal(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const { status, detail } = error as Error & { status?: unknown; detail?: unknown };
  const said = typeof detail === 'string' ? detail : error.message;
  return status === 409 && RUNTIME_RUN_ENDED_REFUSAL_PATTERN.test(said);
}
