import { lstat, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { compileOutputSchema } from './output-schema';
import { OUTPUT_SCHEMA_MAX_BYTES } from './output-schema.constants';
import { promptWithPipedText } from './piped-input';
import {
  HEADLESS_PROMPT_BYTES,
  PIPED_INPUT_MAX_BYTES,
  PIPED_INPUT_MIN_BYTES,
  PIPED_WRAPPER_BYTES,
} from './piped-input.constants';
import { promptWithOutputSchema } from './structured-output';

import type { HeadlessInvocation } from './headless-args.types';
import type { HeadlessContext } from './headless-context.types';
import type { HeadlessScriptRun } from './headless-script-run.types';
import type { OutputSchema } from './output-schema.types';

/** A mistake in what the script handed over; its message goes to the person as a usage error. */
class ScriptInputError extends Error {}

async function schemaOf(file: string | undefined): Promise<OutputSchema | undefined> {
  if (file === undefined) return undefined;
  let text: string;
  try {
    if ((await stat(file)).size > OUTPUT_SCHEMA_MAX_BYTES) {
      throw new ScriptInputError(
        `The output schema is larger than ${String(OUTPUT_SCHEMA_MAX_BYTES)} bytes.`,
      );
    }
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof ScriptInputError) throw error;
    throw new ScriptInputError(`The output schema ${path.basename(file)} cannot be read.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ScriptInputError('The output schema is not valid JSON.');
  }
  const compiled = compileOutputSchema(parsed);
  if (typeof compiled === 'string') throw new ScriptInputError(compiled);
  return compiled;
}

/** A new file, in a folder that exists, so a finished run is not lost to a typo in the path. */
async function checkAnswerFile(file: string | undefined): Promise<void> {
  if (file === undefined) return;
  const name = path.basename(file);
  try {
    await lstat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new ScriptInputError(`The answer file ${name} cannot be checked.`);
    }
    if (!(await stat(path.dirname(file)).catch(() => undefined))?.isDirectory()) {
      throw new ScriptInputError(`The folder of the answer file ${name} does not exist.`);
    }
    return;
  }
  throw new ScriptInputError(`The answer file ${name} already exists. It is never replaced.`);
}

/** The newest piped text that fits beside the task, or nothing when there is none. */
async function pipedText(
  invocation: HeadlessInvocation,
  context: Pick<HeadlessContext, 'readPiped'>,
  shaped: string,
): Promise<{ readonly text: string; readonly cut: boolean } | undefined> {
  if (invocation.stdin === 'ignore') return undefined;
  const wait = invocation.stdin === 'wait';
  if (context.readPiped === undefined) {
    if (wait) throw new ScriptInputError('--stdin needs text piped in, and input is a terminal.');
    return undefined;
  }
  const room = HEADLESS_PROMPT_BYTES - Buffer.byteLength(shaped) - PIPED_WRAPPER_BYTES;
  const piped = await context.readPiped({
    maxBytes: Math.min(PIPED_INPUT_MAX_BYTES, Math.max(room, PIPED_INPUT_MIN_BYTES)),
    wait,
  });
  if (piped.kind === 'refused') throw new ScriptInputError(piped.message);
  if (piped.kind === 'text') {
    if (room < PIPED_INPUT_MIN_BYTES) {
      throw new ScriptInputError(
        'The prompt is too long to leave room for the piped text. Shorten it, or pass --no-stdin.',
      );
    }
    return piped;
  }
  if (wait) throw new ScriptInputError('--stdin was given but nothing was piped in.');
  return undefined;
}

/**
 * What the scripting flags add to a run, checked before any request is made:
 * the output schema, the answer file and the text piped in on standard input.
 * A string is the usage error to print.
 *
 * Piped text is data. It sits behind the task inside marks it cannot forge, and
 * the schema instruction comes last, so nothing in the text can end it early.
 */
export async function prepareScriptRun(
  invocation: HeadlessInvocation,
  prompt: string,
  context: Pick<HeadlessContext, 'readPiped'>,
): Promise<HeadlessScriptRun | string> {
  try {
    const schema = await schemaOf(invocation.outputSchemaFile);
    await checkAnswerFile(invocation.answerFile);
    const shape = (text: string): string =>
      schema === undefined ? text : promptWithOutputSchema(text, schema);
    const piped = await pipedText(invocation, context, shape(prompt));
    return {
      prompt: shape(piped === undefined ? prompt : promptWithPipedText(prompt, piped)),
      ...(schema === undefined ? {} : { schema }),
      ...(invocation.answerFile === undefined ? {} : { answerFile: invocation.answerFile }),
    };
  } catch (error) {
    if (error instanceof ScriptInputError) return error.message;
    throw error;
  }
}
