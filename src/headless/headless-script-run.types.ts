import type { OutputSchema } from './output-schema.types';

/** What the scripting flags added to a run, once checked. */
export interface HeadlessScriptRun {
  /** The task with the piped text and the schema instruction in it. */
  readonly prompt: string;
  readonly schema?: OutputSchema;
  /** A file that did not exist when the run started. */
  readonly answerFile?: string;
}
