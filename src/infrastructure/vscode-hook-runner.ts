import { resolveExecutable, runBoundedCommand } from './bounded-command-runner';

import type { HookRunResult, HookRunnerPort } from '../services/lifecycle-hook.types';

/**
 * Runs one hook command through the same bounded runner the agent's own
 * commands use: piped stdio, captured and truncated output, no shell.
 *
 * No shell is the important part. A hook is a command and its arguments, not a
 * string handed to `sh -c`, so a path with a space in it cannot become two
 * arguments and a semicolon in a setting cannot become a second command.
 */
export class VscodeHookRunner implements HookRunnerPort {
  constructor(private readonly cwd: () => string | undefined) {}

  async run(
    spec: { command: string; arguments: readonly string[]; timeoutMs: number; input: string },
    signal?: AbortSignal,
  ): Promise<HookRunResult> {
    const cwd = this.cwd();
    if (cwd === undefined) return { exitCode: undefined, timedOut: false };
    const executable = await resolveExecutable(spec.command);
    const controller = new AbortController();
    const state = { timedOut: false };
    const abort = (): void => {
      controller.abort();
    };
    const timer = setTimeout(() => {
      state.timedOut = true;
      abort();
    }, spec.timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted === true) abort();
    try {
      const result = await runBoundedCommand(
        executable,
        [...spec.arguments],
        cwd,
        controller.signal,
        spec.input,
      );
      return {
        exitCode: result.exitCode,
        timedOut: false,
        output: [result.stdout, result.stderr].filter((part) => part !== '').join('\n'),
      };
    } catch (error: unknown) {
      // The bounded runner rejects when it is stopped, so a timeout arrives here.
      if (state.timedOut) return { exitCode: undefined, timedOut: true };
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
}
