import '../core/executable-lookup-guard';

import { argv, cwd, env, exit, stderr, stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';

import { headlessExitCode } from '../core/headless-outcome';
import { isInteractiveInvocation } from '../core/interactive-invocation';

import { runChatCli } from './chat-cli';
import { CHAT_COMMAND } from './chat-cli.constants';
import { fileChatHistory } from './chat-history';
import { createChatTerminal } from './chat-terminal';
import { HEADLESS_EXIT_GRACE_MS } from './headless-args.constants';
import { runHeadlessCli } from './headless-cli';
import { runImportCommand } from './import-cli';
import { IMPORT_COMMAND } from './import-cli.constants';
import { openUrlWithPlatform } from './mcp/mcp-open-url';
import { runOrchestrateCli } from './orchestrate-cli';
import { ORCHESTRATE_COMMAND } from './orchestrate-cli.constants';
import { readPipedInput } from './piped-input';

import type { HeadlessEnvironment, HeadlessIo } from './headless-args.types';
import type { HeadlessContext } from './headless-context.types';
import type { PipedInputRequest } from './piped-input.types';

/**
 * The process entry point: `clawai -p "<task>"`, or `node dist/headless.mjs`.
 *
 * Only the process lives here — argv, env, the streams, and Ctrl-C. SIGINT
 * aborts the run, which the SDK reports as cancelled (exit 130); a second one
 * exits at once. Everything else is `runHeadlessCli`, which is tested without
 * a process. The exit codes are the contract in `core/headless-outcome.ts`.
 */
const controller = new AbortController();
process.on('SIGINT', () => {
  if (controller.signal.aborted) exit(headlessExitCode('cancelled'));
  controller.abort();
});

async function confirmOnTerminal(question: string): Promise<boolean> {
  const lines = createInterface({ input: stdin, output: stderr });
  try {
    return /^y(?:es)?$/iu.test((await lines.question(question)).trim());
  } finally {
    lines.close();
  }
}

/**
 * Ends the process with `code` once the event loop drains.
 *
 * A direct `exit()` right after a TLS fetch that ended in a 4xx trips a libuv
 * assertion on Windows (`UV_HANDLE_CLOSING`), and the shell then sees 127 instead
 * of the documented code. Setting `exitCode` lets the sockets close first; the
 * unreferenced timer forces the exit only when something keeps the loop alive.
 */
function exitWhenDrained(code: number): void {
  process.exitCode = code;
  setTimeout(() => exit(code), HEADLESS_EXIT_GRACE_MS).unref();
}

/** The chat gets a terminal only when both ends are one; otherwise it refuses to start. */
async function runChat(
  args: readonly string[],
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: HeadlessContext,
): Promise<number> {
  const history = fileChatHistory(environment);
  const terminal =
    stdin.isTTY && stdout.isTTY
      ? createChatTerminal({ input: stdin, output: stdout, history: await history.load() })
      : undefined;
  return runChatCli(args, environment, io, { ...context, terminal, history, forceExit: exit });
}

try {
  const args = argv.slice(2);
  const subcommand =
    args[0] === ORCHESTRATE_COMMAND || args[0] === IMPORT_COMMAND || args[0] === CHAT_COMMAND;
  const run =
    args[0] === IMPORT_COMMAND
      ? runImportCommand
      : args[0] === CHAT_COMMAND
        ? runChat
        : args[0] === ORCHESTRATE_COMMAND
          ? runOrchestrateCli
          : runHeadlessCli;
  exitWhenDrained(
    await run(
      subcommand ? args.slice(1) : args,
      env,
      {
        stdout: (text) => stdout.write(text),
        stderr: (text) => stderr.write(text),
        // Only a person at a terminal can approve; a pipe cannot, so it is denied.
        ...(stdin.isTTY ? { confirm: confirmOnTerminal } : {}),
      },
      {
        cwd: cwd(),
        signal: controller.signal,
        // Standard input is read only when something is piped into it.
        ...(stdin.isTTY
          ? {}
          : {
              readPiped: (request: PipedInputRequest) =>
                readPipedInput(stdin, request, controller.signal),
            }),
        // Presence is reported only while a person is at the keyboard.
        interactive: isInteractiveInvocation(
          { stdinTty: stdin.isTTY, stderrTty: stderr.isTTY },
          env,
        ),
        // A browser is opened only for a person at a terminal; the URL is always printed.
        ...(stdin.isTTY && stdout.isTTY
          ? {
              openUrl: (url: string) => {
                openUrlWithPlatform(url);
              },
            }
          : {}),
      },
    ),
  );
} catch (error) {
  // Anything thrown past the SDK is a failed attempt, not a usage error.
  stderr.write(`${error instanceof Error ? error.message : 'Headless run failed'}\n`);
  exitWhenDrained(headlessExitCode('failed'));
}
