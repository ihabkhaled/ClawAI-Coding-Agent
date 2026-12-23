import type { GoalCheckCommand } from './goal-check.types';

/** How a task is proven done. Only a command can be checked without asking the user. */
export type SpecTaskCheck =
  | { readonly kind: 'command'; readonly text: string; readonly command: GoalCheckCommand }
  | { readonly kind: 'person'; readonly text: string };

export interface SpecTask {
  /** Its place in the file, counted from one. */
  readonly number: number;
  readonly title: string;
  /** The lines under the title, without the line that says how it was finished. */
  readonly details: string;
  readonly done: boolean;
  /** Why it is ticked. Absent when somebody ticked the box by hand. */
  readonly doneNote?: string;
  /** All of them must pass. Never empty. */
  readonly checks: readonly SpecTaskCheck[];
  /** The line of the check box, and the line after the task, counted from zero. */
  readonly startLine: number;
  readonly endLine: number;
}

/** What finished a task, for the note in the file. */
export interface SpecTaskProof {
  readonly passed: readonly string[];
  readonly confirmed: boolean;
  /** The user confirmed a task whose command check was not run or did not pass. */
  readonly skippedCheck: boolean;
  /** ISO date without the time. */
  readonly date: string;
}
