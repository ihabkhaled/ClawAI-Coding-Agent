import {
  CHAT_BLOCK_MARK,
  CHAT_CONTINUATION_PROMPT,
  CHAT_MESSAGE_MAX_BYTES,
  CHAT_PROMPT,
} from './chat-cli.constants';
import { terminalText } from './terminal-text';

import type { ChatTerminal } from './chat-cli.types';

export type ChatMessage =
  | { readonly kind: 'message'; readonly text: string }
  /** Input ended: Ctrl+D, or the terminal closed. */
  | { readonly kind: 'end' }
  | { readonly kind: 'too-long' };

/** An odd number of trailing backslashes continues the line; an even number is typed text. */
function continues(line: string): boolean {
  const slashes = /\\+$/u.exec(line)?.[0].length ?? 0;
  return slashes % 2 === 1;
}

/**
 * One message from the person: a line, a line that ends with a backslash and goes
 * on, or a block between two lines that hold only `"""`. Typed text has no escape
 * sequences left in it, so a pasted one cannot reach the model or the history.
 */
export async function readChatMessage(terminal: ChatTerminal): Promise<ChatMessage> {
  const first = await terminal.ask(CHAT_PROMPT);
  if (first === undefined) return { kind: 'end' };
  const block = first.trim() === CHAT_BLOCK_MARK;
  const lines: string[] = block ? [] : [first];
  let size = Buffer.byteLength(first);
  let open = block || continues(first);
  while (open) {
    const next = await terminal.ask(CHAT_CONTINUATION_PROMPT);
    if (next === undefined) return { kind: 'end' };
    size += Buffer.byteLength(next) + 1;
    if (size > CHAT_MESSAGE_MAX_BYTES) return { kind: 'too-long' };
    if (block && next.trim() === CHAT_BLOCK_MARK) break;
    lines.push(next);
    open = block || continues(next);
  }
  const text = lines
    .map((line, index) => (!block && index < lines.length - 1 ? line.slice(0, -1) : line))
    .join('\n');
  return size > CHAT_MESSAGE_MAX_BYTES
    ? { kind: 'too-long' }
    : { kind: 'message', text: terminalText(text).trim() };
}
