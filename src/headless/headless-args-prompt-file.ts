import fs from 'node:fs';
import path from 'node:path';

import { HEADLESS_MAX_PROMPT_FILE_BYTES } from './headless-inputs.constants';

import type { PromptFileRead, PromptFileReaders } from './headless-args-prompt-file.types';

type Last = (field: string) => string | undefined;

const STDIN_NAME = '-';

/** The reason a file could not be read, in words that carry no file content and no path. */
function reasonOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'not found';
  if (code === 'EACCES' || code === 'EPERM') return 'permission denied';
  return 'unreadable';
}

/** The real readers: the size is checked with `stat` before the file is read into memory. */
export const NODE_PROMPT_FILE_READERS: PromptFileReaders = {
  readFile(file: string, maxBytes: number): PromptFileRead {
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) return { failure: 'not a file' };
      if (stat.size > maxBytes) return { tooLarge: true };
      return { bytes: fs.readFileSync(file) };
    } catch (error) {
      return { failure: reasonOf(error) };
    }
  },
  readStdin: () => fs.readFileSync(0),
  // `isTTY` is undefined (not true) when standard input is piped.
  stdinIsTty: () => process.stdin.isTTY,
};

/**
 * The field reader for a run, with `--prompt-file` folded in as the `prompt`.
 *
 * No `--prompt-file` returns the plain reader, so nothing else changes. A string
 * is the usage message for the first mistake; a file's content is never in it.
 * Reading is synchronous, as the rest of argument parsing is.
 */
export function lastWithPromptFile(
  values: ReadonlyMap<string, readonly string[]>,
  cwd: string,
  readers: PromptFileReaders = NODE_PROMPT_FILE_READERS,
): Last | string {
  const last: Last = (field) => values.get(field)?.at(-1);
  const file = last('promptFile');
  if (file === undefined) return last;
  if (values.has('prompt')) return '--prompt-file cannot be combined with -p.';
  const prompt = promptFrom(file, cwd, readers);
  if ('usage' in prompt) return prompt.usage;
  return (field) => (field === 'prompt' ? prompt.prompt : last(field));
}

function promptFrom(
  file: string,
  cwd: string,
  readers: PromptFileReaders,
): { readonly prompt: string } | { readonly usage: string } {
  const standardInput = file === STDIN_NAME;
  const target = standardInput ? STDIN_NAME : path.resolve(cwd, file);
  const name = path.basename(target);
  const bytes = standardInput ? stdinBytes(readers) : fileBytes(target, name, readers);
  if (typeof bytes === 'string') return { usage: bytes };
  if (bytes.length > HEADLESS_MAX_PROMPT_FILE_BYTES) return { usage: tooLarge(name) };
  let text: string;
  try {
    // A leading byte order mark is dropped by the decoder (`ignoreBOM` is false).
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { usage: `--prompt-file ${name} is not valid UTF-8.` };
  }
  if (text.trim().length === 0) return { usage: `--prompt-file ${name} is empty.` };
  return { prompt: text };
}

function tooLarge(name: string): string {
  return `--prompt-file ${name} is larger than ${String(HEADLESS_MAX_PROMPT_FILE_BYTES)} bytes.`;
}

function fileBytes(target: string, name: string, readers: PromptFileReaders): Uint8Array | string {
  const read = readers.readFile(target, HEADLESS_MAX_PROMPT_FILE_BYTES);
  if ('failure' in read) return `--prompt-file ${name} could not be read: ${read.failure}.`;
  if ('tooLarge' in read) return tooLarge(name);
  return read.bytes;
}

function stdinBytes(readers: PromptFileReaders): Uint8Array | string {
  if (readers.stdinIsTty()) return '--prompt-file - needs the task piped into standard input.';
  try {
    return readers.readStdin();
  } catch {
    return '--prompt-file - could not be read: standard input is unreadable.';
  }
}
