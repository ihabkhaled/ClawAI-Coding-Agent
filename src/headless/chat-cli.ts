import { describeHeadlessOutcome, headlessExitCode } from '../core/headless-outcome';

import { parseChatArgs } from './chat-args';
import { CHAT_GREETING, CHAT_HELP, CHAT_HISTORY_SHOWN, CHAT_USAGE } from './chat-cli.constants';
import { chatLocalCommand } from './chat-commands';
import { readChatMessage } from './chat-input';
import { ChatInterrupts } from './chat-interrupt';
import { agentConfigFor } from './headless-agent-config';
import { authFromEnvironment } from './headless-args';
import { agentOrUsage, scopeOf, usageError } from './headless-cli';
import { resolveHeadlessInputs } from './headless-inputs';
import { writeEvent } from './headless-output';
import { startHeadlessSandbox } from './headless-sandbox';
import { fileSessionStore } from './headless-session-store';
import { expandHeadlessPrompt } from './headless-slash-commands';
import { threadToResume } from './headless-thread';
import { terminalText } from './terminal-text';

import type { AgentCommandSandbox } from '../sdk/command-confinement.types';
import type { Agent, AgentResult } from '../sdk/create-agent.types';
import type { ChatContext, ChatTerminal } from './chat-cli.types';
import type { HeadlessEnvironment, HeadlessInvocation, HeadlessIo } from './headless-args.types';
import type { HeadlessSessionStore } from './headless-session-store.types';

/** Everything one chat holds while it lasts. */
interface Chat {
  readonly invocation: HeadlessInvocation;
  readonly environment: HeadlessEnvironment;
  readonly io: HeadlessIo;
  readonly context: ChatContext;
  readonly terminal: ChatTerminal;
  readonly sessions: HeadlessSessionStore;
  readonly interrupts: ChatInterrupts;
  agent: Agent;
  /** The run in progress; its signal also answers the question a run is waiting on. */
  running: AbortController | undefined;
  exiting: boolean;
  readonly typed: string[];
}

/**
 * One conversation in the terminal.
 *
 * Needs a real terminal, because an approval can only be answered by a person who
 * can see it; with a pipe or a CI job it refuses to start instead of denying each
 * question one by one. Everything the model or a tool says is stripped of terminal
 * codes before it is printed, so it cannot draw a false question.
 */
async function chatRun(
  argv: readonly string[],
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: ChatContext,
): Promise<number> {
  const parsed = parseChatArgs(argv, environment, context.cwd);
  if (parsed.kind === 'help') {
    io.stdout(CHAT_USAGE);
    return 0;
  }
  if (parsed.kind === 'usage') return usageError(io, parsed.message);
  const opened = await openChat(parsed.invocation, environment, io, context);
  if (typeof opened === 'number') return opened;
  try {
    return await converse(opened.chat, parsed.first, opened.makeAgent);
  } finally {
    await opened.sandbox?.close();
  }
}

/** `clawai chat`; the terminal is released however it ends, so the process can exit. */
export async function runChatCli(
  argv: readonly string[],
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: ChatContext,
): Promise<number> {
  try {
    return await chatRun(argv, environment, io, context);
  } finally {
    context.terminal?.close();
  }
}

interface OpenedChat {
  readonly chat: Chat;
  readonly makeAgent: (thread: string | undefined) => Agent | string;
  readonly sandbox: AgentCommandSandbox | undefined;
}

function sessionsOf(context: ChatContext, environment: HeadlessEnvironment): HeadlessSessionStore {
  return context.sessions ?? fileSessionStore(environment);
}

/** Everything before the first question: terminal, sign-in, files, thread, sandbox and agent; or the exit code. */
async function openChat(
  invocation: HeadlessInvocation,
  environment: HeadlessEnvironment,
  io: HeadlessIo,
  context: ChatContext,
): Promise<OpenedChat | number> {
  const { terminal } = context;
  if (terminal === undefined) {
    io.stderr('clawai chat needs a terminal. In a script, use clawai -p "<task>".\n');
    return headlessExitCode('unusable');
  }
  const auth = authFromEnvironment(environment);
  if (auth === undefined) {
    io.stderr('No credential: set CLAW_TOKEN, or CLAW_EMAIL and CLAW_PASSWORD.\n');
    return headlessExitCode('unauthenticated');
  }
  const inputs = await resolveHeadlessInputs(invocation, context.cwd);
  if (!inputs.ok) return usageError(io, inputs.message);
  const sessions = sessionsOf(context, environment);
  const threadId = await threadToResume(invocation, sessions, scopeOf(invocation));
  if (threadId === null) return usageError(io, 'There is no previous thread to --continue.');
  const sandbox = await startHeadlessSandbox(invocation.sandbox, io);
  if (typeof sandbox === 'string') return usageError(io, sandbox);
  const held: { chat?: Chat } = {};
  const chatIo: HeadlessIo = { ...io, confirm: (question) => confirmOn(held.chat, question) };
  const makeAgent = (thread: string | undefined): Agent | string =>
    agentOrUsage(
      agentConfigFor({
        invocation,
        inputs,
        auth,
        threadId: thread,
        environment,
        io: chatIo,
        transport: context.transport,
        interactive: true,
        sandbox,
      }),
    );
  const agent = makeAgent(threadId);
  if (typeof agent === 'string') {
    await sandbox?.close();
    return usageError(io, agent);
  }
  const chat: Chat = {
    invocation,
    environment,
    io,
    context,
    terminal,
    sessions,
    interrupts: new ChatInterrupts(),
    agent,
    running: undefined,
    exiting: false,
    typed: [...((await context.history?.load()) ?? [])],
  };
  held.chat = chat;
  return { chat, makeAgent, sandbox };
}

/** A yes or no from the person, who can end the question with Ctrl+C. */
async function confirmOn(chat: Chat | undefined, question: string): Promise<boolean> {
  if (chat === undefined) return false;
  const answer = await chat.terminal.ask(terminalText(question), chat.running?.signal);
  return answer !== undefined && /^y(?:es)?$/iu.test(answer.trim());
}

function hookInterrupts(chat: Chat): void {
  chat.terminal.onInterrupt(() => {
    const action = chat.interrupts.press(chat.running !== undefined);
    if (action === 'stop-run') {
      chat.io.stderr('\nStopping the run. Press Ctrl+C again to leave.\n');
      chat.running?.abort();
    } else if (action === 'warn') {
      chat.io.stderr('\nPress Ctrl+C again, or Ctrl+D, to leave.\n');
    } else {
      chat.exiting = true;
      chat.running?.abort();
      chat.terminal.close();
      chat.context.forceExit?.(headlessExitCode('cancelled'));
    }
  });
  chat.context.signal?.addEventListener(
    'abort',
    () => {
      chat.exiting = true;
      chat.running?.abort();
      chat.terminal.close();
    },
    { once: true },
  );
}

/** The loop: read a message, run it or obey it, until the person leaves. */
async function converse(
  chat: Chat,
  first: string | undefined,
  makeAgent: (thread: string | undefined) => Agent | string,
): Promise<number> {
  hookInterrupts(chat);
  chat.io.stderr(CHAT_GREETING);
  let text = first;
  for (;;) {
    text ??= await nextText(chat);
    if (text === undefined || chat.exiting) break;
    if (text.length > 0 && (await handle(chat, text, makeAgent))) break;
    text = undefined;
  }
  return chat.exiting ? headlessExitCode('cancelled') : 0;
}

/** The next message typed, empty when it could not be used, undefined when input ended. */
async function nextText(chat: Chat): Promise<string | undefined> {
  const message = await readChatMessage(chat.terminal);
  chat.interrupts.typed();
  if (message.kind === 'end') return undefined;
  if (message.kind === 'too-long') {
    chat.io.stderr('That message is too long. Send it as a file the agent can read.\n');
    return '';
  }
  return message.text;
}

/** Handles one message; true when the chat should end. */
async function handle(
  chat: Chat,
  text: string,
  makeAgent: (thread: string | undefined) => Agent | string,
): Promise<boolean> {
  chat.typed.push(text);
  await chat.context.history?.add(text);
  const command = chatLocalCommand(text);
  if (command === 'exit') return true;
  if (command === 'help') chat.io.stderr(CHAT_HELP);
  else if (command === 'thread') {
    chat.io.stderr(`thread ${chat.agent.threadId ?? '(none yet; send a message first)'}\n`);
  } else if (command === 'history') {
    chat.io.stderr(`${chat.typed.slice(-CHAT_HISTORY_SHOWN).map(historyRow).join('\n')}\n`);
  } else if (command === 'new') {
    const next = makeAgent(undefined);
    if (typeof next === 'string') chat.io.stderr(`${next}\n`);
    else {
      chat.agent = next;
      chat.io.stderr('New conversation.\n');
    }
  } else await runMessage(chat, text);
  return false;
}

function historyRow(message: string): string {
  return `  ${message.replaceAll('\n', ' ')}`;
}

/** One message to the agent, with the first Ctrl+C stopping it. */
async function runMessage(chat: Chat, text: string): Promise<void> {
  let prompt: string;
  try {
    prompt = expandHeadlessPrompt(text);
  } catch (error) {
    chat.io.stderr(`${error instanceof Error ? error.message : 'That command cannot run here.'}\n`);
    return;
  }
  const controller = new AbortController();
  chat.running = controller;
  try {
    const result = await chat.agent.run(prompt, {
      title: 'Chat',
      typedWords: text,
      maxTurns: chat.invocation.maxTurns,
      maxToolCalls: chat.invocation.maxToolCalls,
      maxDurationMs: chat.invocation.maxDurationMs,
      budgetProfile: chat.invocation.budgetProfile,
      autoContinue: chat.invocation.autoContinue,
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type !== 'run.finished') writeEvent('text', event, chat.io);
      },
    });
    await finishMessage(chat, result);
  } finally {
    chat.running = undefined;
    chat.interrupts.runEnded();
  }
}

async function finishMessage(chat: Chat, result: AgentResult): Promise<void> {
  if (result.text.length > 0 && !result.text.endsWith('\n')) chat.io.stdout('\n');
  if (result.outcome !== 'completed') {
    const reason = result.error === undefined ? '' : ` ${terminalText(result.error)}`;
    chat.io.stderr(`[${result.outcome}] ${describeHeadlessOutcome(result.outcome)}${reason}\n`);
  }
  if (result.threadId !== undefined) {
    await chat.sessions.remember(scopeOf(chat.invocation), result.threadId);
  }
}
