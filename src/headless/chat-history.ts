import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { redactText } from '../core/redaction';

import {
  CHAT_HISTORY_FILE,
  CHAT_HISTORY_MAX_ENTRIES,
  CHAT_HISTORY_MAX_FILE_BYTES,
  CHAT_HISTORY_MAX_LINE_CHARS,
} from './chat-cli.constants';
import { headlessStateDirectory } from './headless-session-store';
import { terminalText } from './terminal-text';

import type { ChatHistoryStore } from './chat-cli.types';
import type { HeadlessEnvironment } from './headless-args.types';

/** One line to keep, or nothing: a message with a secret in it is never written down. */
export function historyLine(message: string): string | undefined {
  const line = terminalText(message)
    .replace(/\s*\n\s*/gu, ' ')
    .trim();
  if (line.length === 0 || line.length > CHAT_HISTORY_MAX_LINE_CHARS) return undefined;
  return redactText(line) === line ? line : undefined;
}

/** The file's lines, oldest first; a file that is missing, too large or unreadable is empty history. */
async function readLines(file: string): Promise<readonly string[]> {
  try {
    if ((await stat(file)).size > CHAT_HISTORY_MAX_FILE_BYTES) return [];
    return (await readFile(file, 'utf8'))
      .split('\n')
      .map((line) => historyLine(line))
      .filter((line): line is string => line !== undefined)
      .slice(-CHAT_HISTORY_MAX_ENTRIES);
  } catch {
    return [];
  }
}

/**
 * What was typed in earlier chats: a text file under the state directory, owner
 * only, the newest 500 messages, one per line. A write that fails is ignored,
 * because losing the up arrow must never end a conversation.
 */
export function fileChatHistory(environment: HeadlessEnvironment): ChatHistoryStore {
  const directory = headlessStateDirectory(environment);
  const file = path.join(directory, CHAT_HISTORY_FILE);
  return {
    load: () => readLines(file),
    add: async (message) => {
      const line = historyLine(message);
      if (line === undefined) return;
      try {
        const lines = [...(await readLines(file)), line].slice(-CHAT_HISTORY_MAX_ENTRIES);
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const temporary = `${file}.${String(process.pid)}.tmp`;
        await writeFile(temporary, `${lines.join('\n')}\n`, { mode: 0o600 });
        await rename(temporary, file);
      } catch {
        // History is a convenience.
      }
    },
  };
}
