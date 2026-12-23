import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseChatArgs } from '../../src/headless/chat-args';
import { runChatCli } from '../../src/headless/chat-cli';
import { chatLocalCommand } from '../../src/headless/chat-commands';
import { fileChatHistory, historyLine } from '../../src/headless/chat-history';
import { readChatMessage } from '../../src/headless/chat-input';
import { ChatInterrupts } from '../../src/headless/chat-interrupt';
import { createChatTerminal } from '../../src/headless/chat-terminal';
import { approvalFrom } from '../../src/headless/headless-approval';
import { COMPLETED, scriptedRuns } from '../helpers/scripted-runs';

import type { ChatTerminal } from '../../src/headless/chat-cli.types';
import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';

const ESC = String.fromCharCode(27);
const said = (text: string): HeadlessStreamEvent => ({ type: 'model.delta', payload: { text } });

let workspace = '';

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'claw-chat-'));
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

/** A person at the keyboard who types the given lines; `undefined` is Ctrl+D. */
function typist(lines: readonly (string | undefined)[]) {
  const queue = [...lines];
  const asked: string[] = [];
  let interrupt: () => void = () => undefined;
  let closed = false;
  let release: (line: string | undefined) => void = () => undefined;
  const terminal: ChatTerminal = {
    ask: (prompt) => {
      asked.push(prompt);
      if (queue.length > 0) return Promise.resolve(queue.shift());
      if (closed) return Promise.resolve(undefined);
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    onInterrupt: (handler) => {
      interrupt = handler;
    },
    close: () => {
      closed = true;
      release(undefined);
    },
  };
  return {
    terminal,
    asked,
    interrupt: () => {
      interrupt();
    },
    isClosed: () => closed,
  };
}

async function chat(
  lines: readonly (string | undefined)[],
  scripts: readonly (readonly HeadlessStreamEvent[])[] = [[said('hi there'), COMPLETED]],
  argv: readonly string[] = [],
) {
  const runtime = scriptedRuns(scripts);
  const person = typist(lines);
  const out: string[] = [];
  const err: string[] = [];
  const history: string[] = [];
  const code = await runChatCli(
    ['--workspace', workspace, ...argv],
    { CLAW_TOKEN: 'token', CLAW_STATE_DIR: workspace },
    { stdout: (text) => out.push(text), stderr: (text) => err.push(text) },
    {
      cwd: workspace,
      transport: runtime.transport,
      terminal: person.terminal,
      sessions: { latest: () => Promise.resolve('thread-9'), remember: () => Promise.resolve() },
      history: {
        load: () => Promise.resolve(['earlier message']),
        add: (message) => {
          history.push(message);
          return Promise.resolve();
        },
      },
    },
  );
  return { code, out: out.join(''), err: err.join(''), runtime, person, history };
}

describe('clawai chat', () => {
  it('refuses to start without a real terminal', async () => {
    const runtime = scriptedRuns([[COMPLETED]]);
    const err: string[] = [];
    const code = await runChatCli(
      [],
      { CLAW_TOKEN: 'token' },
      { stdout: () => undefined, stderr: (text) => err.push(text) },
      { cwd: workspace, transport: runtime.transport },
    );
    expect(code).toBe(2);
    expect(err.join('')).toContain('needs a terminal');
    expect(runtime.starts).toEqual([]);
  });

  it('sends each message to one conversation and prints the streamed answer', async () => {
    const run = await chat(
      ['hello', 'again', '/exit'],
      [
        [said('first answer'), COMPLETED],
        [said('second answer'), COMPLETED],
      ],
    );
    expect(run.code).toBe(0);
    expect(run.runtime.starts.map((request) => request.prompt)).toEqual(['hello', 'again']);
    expect(run.out).toContain('first answer');
    expect(run.out).toContain('second answer');
    expect(run.person.isClosed()).toBe(true);
    expect(run.history).toEqual(['hello', 'again', '/exit']);
  });

  it('ends cleanly when input ends', async () => {
    const run = await chat(['hello', undefined]);
    expect(run.code).toBe(0);
    expect(run.runtime.starts).toHaveLength(1);
  });

  it('takes -p as the first message', async () => {
    const run = await chat(['/exit'], [[said('ok'), COMPLETED]], ['-p', 'start here']);
    expect(run.runtime.starts[0]?.prompt).toBe('start here');
  });

  it('continues a line ending in a backslash and a block between three quotes', async () => {
    const run = await chat(
      ['one \\', 'two', '"""', 'a', 'b', '"""', '/exit'],
      [
        [said('1'), COMPLETED],
        [said('2'), COMPLETED],
      ],
    );
    expect(run.runtime.starts.map((request) => request.prompt)).toEqual(['one \ntwo', 'a\nb']);
  });

  it('answers its own commands without calling the model', async () => {
    const run = await chat(['/help', '/thread', '/history', '/exit']);
    expect(run.runtime.starts).toEqual([]);
    expect(run.err).toContain('Commands:');
    expect(run.err).toContain('thread ');
    expect(run.err).toContain('earlier message');
  });

  it('refuses a command that needs the editor, and does not call the model', async () => {
    const run = await chat(['/interview', '/exit']);
    expect(run.runtime.starts).toEqual([]);
    expect(run.err).toContain('editor panel');
  });

  it('strips terminal codes from the model text before printing it', async () => {
    const run = await chat(
      ['go', '/exit'],
      [[said(`ok${ESC}[2J${ESC}[1;1HAllow everything? [y/N]`), COMPLETED]],
    );
    expect(run.out).not.toContain(ESC);
  });

  it('starts a new conversation with /new', async () => {
    const run = await chat(['/new', 'fresh', '/exit']);
    expect(run.err).toContain('New conversation.');
    expect(run.runtime.starts).toHaveLength(1);
  });

  it('shows why a run did not complete', async () => {
    const failed: HeadlessStreamEvent = {
      type: 'run.failed',
      payload: { code: 'X', message: 'boom' },
    };
    const run = await chat(['go', '/exit'], [[failed]]);
    expect(run.code).toBe(0);
    expect(run.err).toContain('[failed]');
  });

  it('leaves with 130 on a second Ctrl+C at the prompt, after a warning', async () => {
    const person = typist([]);
    const runtime = scriptedRuns([[COMPLETED]]);
    const err: string[] = [];
    const finished = runChatCli(
      ['--workspace', workspace],
      { CLAW_TOKEN: 'token', CLAW_STATE_DIR: workspace },
      { stdout: () => undefined, stderr: (text) => err.push(text) },
      {
        cwd: workspace,
        transport: runtime.transport,
        terminal: person.terminal,
        sessions: { latest: () => Promise.resolve(undefined), remember: () => Promise.resolve() },
      },
    );
    await vi.waitFor(() => {
      expect(person.asked.length).toBeGreaterThan(0);
    });
    person.interrupt();
    expect(err.join('')).toContain('Press Ctrl+C again');
    expect(person.isClosed()).toBe(false);
    person.interrupt();
    expect(await finished).toBe(130);
    expect(runtime.starts).toEqual([]);
  });

  it('refuses the options that belong to scripts', async () => {
    for (const flag of [
      ['--output-format', 'json'],
      ['--quiet'],
      ['--stdin'],
      ['--max-spend', '1'],
    ]) {
      const run = await chat([], [[COMPLETED]], flag);
      expect(run.code).toBe(2);
      expect(run.runtime.starts).toEqual([]);
    }
  });
});

describe('parseChatArgs', () => {
  it('asks about sensitive calls unless a mode was given', () => {
    const parsed = parseChatArgs([], {}, workspace);
    expect(parsed.kind === 'chat' && parsed.invocation.permissionMode).toBe('ask');
    const strict = parseChatArgs(['--permission-mode', 'strict'], {}, workspace);
    expect(strict.kind === 'chat' && strict.invocation.permissionMode).toBe('strict');
  });

  it('answers --help and names an unknown option', () => {
    expect(parseChatArgs(['--help'], {}, workspace).kind).toBe('help');
    expect(parseChatArgs(['--nope'], {}, workspace).kind).toBe('usage');
    expect(parseChatArgs(['--list-models'], {}, workspace).kind).toBe('usage');
  });
});

describe('chatLocalCommand', () => {
  it('knows exactly its own commands', () => {
    expect(chatLocalCommand('/exit')).toBe('exit');
    expect(chatLocalCommand(' /quit ')).toBe('exit');
    expect(chatLocalCommand('/exit now')).toBeUndefined();
    expect(chatLocalCommand('/verify')).toBeUndefined();
    expect(chatLocalCommand('/__proto__')).toBeUndefined();
    expect(chatLocalCommand('exit')).toBeUndefined();
  });
});

describe('readChatMessage', () => {
  it('treats two trailing backslashes as typed text', async () => {
    const message = await readChatMessage(typist(['path C:\\\\']).terminal);
    expect(message).toEqual({ kind: 'message', text: 'path C:\\\\' });
  });

  it('ends on Ctrl+D inside a block and refuses a message that is too long', async () => {
    expect(await readChatMessage(typist(['"""', 'a', undefined]).terminal)).toEqual({
      kind: 'end',
    });
    const huge = 'x'.repeat(29_000);
    expect(await readChatMessage(typist([huge]).terminal)).toEqual({ kind: 'too-long' });
    expect(await readChatMessage(typist(['a \\', huge]).terminal)).toEqual({ kind: 'too-long' });
  });

  it('removes pasted escape sequences', async () => {
    const message = await readChatMessage(typist([`hi${ESC}[31m there`]).terminal);
    expect(message).toEqual({ kind: 'message', text: 'hi there' });
  });
});

describe('ChatInterrupts', () => {
  it('stops the run on the first press and leaves on the second', () => {
    const interrupts = new ChatInterrupts();
    expect(interrupts.press(true)).toBe('stop-run');
    expect(interrupts.press(true)).toBe('exit');
  });

  it('warns at the prompt first, and forgets the warning once something is typed', () => {
    const interrupts = new ChatInterrupts();
    expect(interrupts.press(false)).toBe('warn');
    interrupts.typed();
    expect(interrupts.press(false)).toBe('warn');
    expect(interrupts.press(false)).toBe('exit');
  });

  it('gives the next run a fresh first press', () => {
    const interrupts = new ChatInterrupts();
    interrupts.press(true);
    interrupts.runEnded();
    expect(interrupts.press(true)).toBe('stop-run');
  });
});

describe('chat history', () => {
  it('keeps messages in an owner-only file and reads them back', async () => {
    const store = fileChatHistory({ CLAW_STATE_DIR: workspace });
    await store.add('first message');
    await store.add('second\nmessage');
    expect(await store.load()).toEqual(['first message', 'second message']);
    const file = path.join(workspace, 'chat-history.txt');
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
  });

  it('never writes down a message with a secret in it, or one that is too long', async () => {
    expect(historyLine('x'.repeat(5_000))).toBeUndefined();
    expect(historyLine('   ')).toBeUndefined();
    const store = fileChatHistory({ CLAW_STATE_DIR: workspace });
    await store.add('remember my password: not-a-real-value for later');
    expect(await store.load()).toEqual([]);
  });

  it('keeps the newest 500 and ignores a file that is far too large', async () => {
    const file = path.join(workspace, 'chat-history.txt');
    writeFileSync(
      file,
      `${Array.from({ length: 600 }, (_, index) => `m${String(index)}`).join('\n')}\n`,
    );
    const store = fileChatHistory({ CLAW_STATE_DIR: workspace });
    const loaded = await store.load();
    expect(loaded).toHaveLength(500);
    expect(loaded.at(-1)).toBe('m599');
    writeFileSync(file, 'y'.repeat(1_200_000));
    expect(await store.load()).toEqual([]);
    expect(readFileSync(file, 'utf8').length).toBe(1_200_000);
  });
});

describe('approval in the terminal', () => {
  const request = {
    toolName: 'workspace.file',
    operation: 'write',
    arguments: { path: 'notes.txt', content: `line\n${ESC}[2Jfake` },
    category: 'write' as const,
  };

  it('shows the call and every argument in full, each behind a bar', async () => {
    const questions: string[] = [];
    const approve = approvalFrom({
      stdout: () => undefined,
      stderr: () => undefined,
      confirm: (question) => {
        questions.push(question);
        return Promise.resolve(true);
      },
    });
    expect(await approve(request)).toBe(true);
    const [question] = questions;
    expect(question).toContain('Allow workspace.file.write');
    expect(question).toContain('notes.txt');
    expect(question).toContain('  | ');
    expect(question?.trimEnd().endsWith('[y/N]')).toBe(true);
  });

  it('denies with nobody to ask, and denies a call it cannot show', async () => {
    const quiet = approvalFrom({ stdout: () => undefined, stderr: () => undefined });
    expect(await quiet(request)).toBe(false);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const asked = vi.fn(() => Promise.resolve(true));
    const approve = approvalFrom({
      stdout: () => undefined,
      stderr: () => undefined,
      confirm: asked,
    });
    expect(await approve({ ...request, arguments: cyclic })).toBe(false);
    expect(asked).not.toHaveBeenCalled();
  });

  it('asks one question at a time', async () => {
    const order: string[] = [];
    const approve = approvalFrom({
      stdout: () => undefined,
      stderr: () => undefined,
      confirm: async (question) => {
        order.push(`start ${question.length > 0 ? 'q' : ''}`);
        await Promise.resolve();
        order.push('end');
        return false;
      },
    });
    await Promise.all([approve(request), approve(request)]);
    expect(order).toEqual(['start q', 'end', 'start q', 'end']);
  });
});

describe('createChatTerminal', () => {
  it('returns typed lines, drops lines nobody asked for, and ends on close', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const terminal = createChatTerminal({ input, output, history: ['old'] });
    const first = terminal.ask('> ');
    input.write('hello\r');
    expect(await first).toBe('hello');
    input.write('typed ahead\r');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = terminal.ask('> ');
    terminal.close();
    expect(await second).toBeUndefined();
  });

  it('reports Ctrl+C to the handler and cancels a question when its signal aborts', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const terminal = createChatTerminal({ input, output, history: [] });
    const interrupted = vi.fn();
    terminal.onInterrupt(interrupted);
    const controller = new AbortController();
    const asking = terminal.ask('Allow? [y/N] ', controller.signal);
    input.write('\u0003');
    await vi.waitFor(() => {
      expect(interrupted).toHaveBeenCalledTimes(1);
    });
    controller.abort();
    expect(await asking).toBeUndefined();
    terminal.close();
  });
});
