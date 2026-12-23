import { headlessExitCode } from '../core/headless-outcome';
import { AGENT_SDK_DEFAULTS } from '../sdk/agent-sdk.constants';
import { createAgent } from '../sdk/create-agent';

import { runShowAccountUsage } from './headless-account-usage';
import { agentConfigFor } from './headless-agent-config';
import { authFromEnvironment, parseHeadlessArgs } from './headless-args';
import { HEADLESS_USAGE } from './headless-args.constants';
import { resolveHeadlessInputs } from './headless-inputs';
import { runListModels } from './headless-list-models';
import { writeEvent } from './headless-output';
import { startHeadlessSandbox } from './headless-sandbox';
import { prepareScriptRun } from './headless-script-input';
import { eventIo, writeAnswerFile, writeFinal } from './headless-script-output';
import { guardedSignal, readAsSpent, runWithSchema } from './headless-script-run';
import { fileSessionStore } from './headless-session-store';
import { startSpendGuard } from './headless-spend';
import { spendNotice } from './headless-spend-notice';
import { threadToResume } from './headless-thread';
import { runMcpLogin } from './mcp/mcp-login-command';

import type { AgentAuth, AgentConfig } from '../sdk/create-agent.types';
import type {
  HeadlessEnvironment,
  HeadlessInvocation,
  HeadlessIo,
  HeadlessParse,
} from './headless-args.types';
import type { HeadlessContext } from './headless-context.types';
import type { HeadlessResult } from './headless-result.types';
import type { HeadlessScriptRun } from './headless-script-run.types';
import type { SpendGuard } from './spend-guard.types';

export type { HeadlessContext } from './headless-context.types';

/**
 * The whole non-interactive run, with the process supplied from outside.
 *
 * Returns the exit code rather than exiting, so every path — usage, missing
 * credential, refusal, cancel, success — is testable without spawning. The
 * credential is read from the environment and handed to the SDK; it is never
 * part of anything written.
 */
export async function runHeadlessCli(
  argv: readonly string[],
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: HeadlessContext,
): Promise<number> {
  const parsed = parseHeadlessArgs(argv, environment, context.cwd);
  if (parsed.kind === 'help') {
    io.stdout(HEADLESS_USAGE);
    return 0;
  }
  if (parsed.kind === 'usage') return usageError(io, parsed.message);
  if (parsed.kind !== 'run') return sideCommand(parsed, environment, io, context);
  const auth = authFromEnvironment(environment);
  if (auth === undefined) {
    io.stderr('No credential: set CLAW_TOKEN, or CLAW_EMAIL and CLAW_PASSWORD.\n');
    return headlessExitCode('unauthenticated');
  }
  return runInvocation(parsed.invocation, { auth, environment, io, context });
}

interface Setup {
  readonly auth: AgentAuth;
  readonly environment: HeadlessEnvironment;
  readonly io: HeadlessIo;
  readonly context: HeadlessContext;
}

async function runInvocation(invocation: HeadlessInvocation, setup: Setup): Promise<number> {
  const { auth, environment, io, context } = setup;
  const inputs = await resolveHeadlessInputs(invocation, context.cwd);
  if (!inputs.ok) return usageError(io, inputs.message);
  const script = await prepareScriptRun(invocation, inputs.prompt, context);
  if (typeof script === 'string') return usageError(io, script);
  const sessions = context.sessions ?? fileSessionStore(environment);
  const scope = scopeOf(invocation);
  const threadId = await threadToResume(invocation, sessions, scope);
  if (threadId === null) return usageError(io, 'There is no previous thread to --continue.');
  const guard = await startSpendGuard(invocation, auth, context);
  if (typeof guard === 'string') {
    io.stderr(`${guard}\n`);
    return headlessExitCode('failed');
  }
  // Said only to a person at a terminal: a script chose its own cost and reads stderr.
  const notice = context.interactive === true ? spendNotice(invocation) : undefined;
  if (notice !== undefined) io.stderr(notice);
  const sandbox = await startHeadlessSandbox(invocation.sandbox, io);
  if (typeof sandbox === 'string') return usageError(io, sandbox);
  try {
    const config = agentConfigFor({
      invocation,
      inputs,
      auth,
      threadId,
      environment,
      io,
      transport: context.transport,
      interactive: context.interactive,
      sandbox,
    });
    const agent = agentOrUsage(config);
    if (typeof agent === 'string') return usageError(io, agent);
    const result = await runAgent({ agent, invocation, script, guard, io, context });
    if (result.threadId !== undefined) await sessions.remember(scope, result.threadId);
    return await report(invocation, script, result, io);
  } finally {
    await sandbox?.close();
  }
}

/** Where a thread is remembered: the backend and the workspace it ran in. */
export function scopeOf(invocation: HeadlessInvocation): { backendUrl: string; workspace: string } {
  return {
    backendUrl: invocation.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl,
    workspace: invocation.workspace,
  };
}

/** The run itself, with its output, its schema check and its spend limit. */
async function runAgent(input: {
  readonly agent: ReturnType<typeof createAgent>;
  readonly invocation: HeadlessInvocation;
  readonly script: HeadlessScriptRun;
  readonly guard: SpendGuard | undefined;
  readonly io: HeadlessIo;
  readonly context: HeadlessContext;
}): Promise<HeadlessResult> {
  const { agent, invocation, script, guard, context } = input;
  const sink = eventIo(invocation, input.io, script.schema !== undefined);
  const { signal, stop } = guardedSignal(context.signal, guard);
  try {
    const result = await runWithSchema(
      {
        agent,
        invocation,
        title: 'Headless run',
        signal,
        onEvent: (event) => {
          if (event.type !== 'run.finished') writeEvent(invocation.outputFormat, event, sink);
        },
      },
      script.prompt,
      script.schema,
    );
    return readAsSpent(result, guard, context.signal?.aborted === true);
  } finally {
    stop();
  }
}

/** Writes the answer file, then the output; a file that cannot be written fails a run that completed. */
async function report(
  invocation: HeadlessInvocation,
  script: HeadlessScriptRun,
  result: HeadlessResult,
  io: HeadlessIo,
): Promise<number> {
  const hasSchema = script.schema !== undefined;
  const problem =
    script.answerFile === undefined
      ? undefined
      : await writeAnswerFile(script.answerFile, result, hasSchema);
  const final: HeadlessResult =
    problem === undefined || result.outcome !== 'completed'
      ? result
      : { ...result, outcome: 'failed', exitCode: headlessExitCode('failed'), error: problem };
  writeFinal(invocation, final, io, hasSchema);
  return final.exitCode;
}

/** `--mcp-login`, `--list-models` and `--usage`: commands that start no run. */
async function sideCommand(
  parsed: Extract<HeadlessParse, { kind: 'login' | 'list-models' | 'account-usage' }>,
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: HeadlessContext,
): Promise<number> {
  if (parsed.kind === 'list-models') {
    return runListModels(parsed.request, authFromEnvironment(environment), io, environment);
  }
  if (parsed.kind === 'account-usage') {
    return runShowAccountUsage(parsed.request, authFromEnvironment(environment), io, environment);
  }
  return runMcpLogin(parsed.login, environment, io, {
    cwd: context.cwd,
    signal: context.signal,
    openUrl: context.openUrl,
    ...context.login,
  });
}

/** The agent, or the usage message when its inputs are unusable (a RangeError from `createAgent`). */
export function agentOrUsage(config: AgentConfig): ReturnType<typeof createAgent> | string {
  try {
    return createAgent(config);
  } catch (error) {
    if (error instanceof RangeError) return error.message;
    throw error;
  }
}

export function usageError(io: HeadlessIo, message: string): number {
  io.stderr(`${message}\n\n${HEADLESS_USAGE}`);
  return headlessExitCode('unusable');
}
