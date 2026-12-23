import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describeHeadlessOutcome } from '../core/headless-outcome';
import { redactJson, redactText } from '../core/redaction';

import { writeResult } from './headless-output';
import { terminalText } from './terminal-text';

import type { HeadlessInvocation, HeadlessIo } from './headless-args.types';
import type { HeadlessResult } from './headless-result.types';

/**
 * Where the events of a run are printed. With a schema the checked JSON is the
 * only thing a script gets on stdout, so the streamed words stay off it; with
 * `--quiet` the tool lines and the footer stay off stderr.
 */
export function eventIo(
  invocation: HeadlessInvocation,
  io: HeadlessIo,
  hasSchema: boolean,
): HeadlessIo {
  if (invocation.outputFormat !== 'text') return io;
  return {
    ...io,
    stdout: hasSchema ? () => undefined : io.stdout,
    stderr: invocation.quiet === true ? () => undefined : io.stderr,
  };
}

/** Why a run that did not complete has no answer, in one plain line. */
function reasonOf(result: HeadlessResult): string {
  const detail = result.error === undefined ? '' : ` ${redactText(terminalText(result.error))}`;
  return `${describeHeadlessOutcome(result.outcome)}${detail}\n`;
}

/**
 * The closing output. `json` is the whole result, `stream-json` ends with a
 * `run.finished` event, and `text` is the answer: the checked JSON when there is a
 * schema, the model's words otherwise. `--quiet` leaves out the footer and says
 * only why when the run did not complete.
 */
export function writeFinal(
  invocation: HeadlessInvocation,
  result: HeadlessResult,
  io: HeadlessIo,
  hasSchema: boolean,
): void {
  const format = invocation.outputFormat;
  if (format === 'stream-json') {
    io.stdout(`${redactJson({ type: 'run.finished', result })}\n`);
    return;
  }
  if (format === 'json') {
    writeResult('json', result, io);
    return;
  }
  if (hasSchema && result.structuredOutput !== undefined) {
    io.stdout(`${redactText(JSON.stringify(result.structuredOutput))}\n`);
  }
  if (invocation.quiet !== true) {
    writeResult('text', hasSchema ? { ...result, text: '' } : result, io);
    return;
  }
  if (!hasSchema && result.text.length > 0 && !result.text.endsWith('\n')) io.stdout('\n');
  if (result.outcome !== 'completed') io.stderr(reasonOf(result));
}

/** The answer alone, as a file. Nothing is written for a run that has no answer. */
function answerText(result: HeadlessResult, hasSchema: boolean): string | undefined {
  if (result.outcome !== 'completed') return undefined;
  if (hasSchema) {
    return result.structuredOutput === undefined
      ? undefined
      : `${JSON.stringify(result.structuredOutput, null, 2)}\n`;
  }
  return `${result.text.trimEnd()}\n`;
}

/**
 * Writes `--answer-file`. The file is created, never replaced, and readable by its
 * owner only; the text has no secrets and no terminal codes. Returns a message when
 * it could not be written.
 */
export async function writeAnswerFile(
  file: string,
  result: HeadlessResult,
  hasSchema: boolean,
): Promise<string | undefined> {
  const text = answerText(result, hasSchema);
  if (text === undefined) return undefined;
  try {
    await writeFile(file, redactText(terminalText(text)), { flag: 'wx', mode: 0o600 });
    return undefined;
  } catch (error) {
    const exists = (error as NodeJS.ErrnoException).code === 'EEXIST';
    return `The answer file ${path.basename(file)} ${exists ? 'already exists and was left as it is.' : 'could not be written.'}`;
  }
}
