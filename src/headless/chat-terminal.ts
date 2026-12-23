import { createInterface } from 'node:readline';

import { CHAT_HISTORY_MAX_ENTRIES } from './chat-cli.constants';

import type { ChatTerminal } from './chat-cli.types';
import type { Readable, Writable } from 'node:stream';

/** Clears what is typed on the line (Ctrl+U), without moving anywhere else. */
const CLEAR_LINE = { ctrl: true, name: 'u' } as const;

/**
 * The chat's terminal on Node's readline: line editing, the up arrow over `history`
 * (oldest first) and Ctrl+C reported to the chat instead of ending the process.
 * Lines that arrive while nothing asked for one are dropped.
 */
export function createChatTerminal(streams: {
  readonly input: Readable;
  readonly output: Writable;
  readonly history: readonly string[];
}): ChatTerminal {
  const lines = createInterface({
    input: streams.input,
    output: streams.output,
    terminal: true,
    history: [...streams.history].reverse(),
    historySize: CHAT_HISTORY_MAX_ENTRIES,
    removeHistoryDuplicates: true,
  });
  const waiting: ((line: string | undefined) => void)[] = [];
  let interrupted: () => void = () => undefined;
  lines.on('line', (line) => {
    waiting.shift()?.(line);
  });
  lines.on('close', () => {
    for (const answer of waiting.splice(0)) answer(undefined);
  });
  lines.on('SIGINT', () => {
    lines.write(null, CLEAR_LINE);
    interrupted();
  });
  return {
    ask: (prompt, signal) =>
      new Promise((resolve) => {
        if (signal?.aborted === true) {
          resolve(undefined);
          return;
        }
        const answer = (line: string | undefined): void => {
          signal?.removeEventListener('abort', cancel);
          resolve(line);
        };
        const cancel = (): void => {
          const at = waiting.indexOf(answer);
          if (at >= 0) waiting.splice(at, 1);
          lines.write(null, CLEAR_LINE);
          streams.output.write('\n');
          answer(undefined);
        };
        signal?.addEventListener('abort', cancel, { once: true });
        const rows = prompt.split('\n');
        const last = rows.pop() ?? '';
        if (rows.length > 0) streams.output.write(`${rows.join('\n')}\n`);
        waiting.push(answer);
        lines.setPrompt(last);
        lines.prompt();
      }),
    onInterrupt: (handler) => {
      interrupted = handler;
    },
    close: () => {
      lines.close();
    },
  };
}
