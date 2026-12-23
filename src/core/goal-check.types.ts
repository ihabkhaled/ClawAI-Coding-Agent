/** A command check, split into a program and its arguments. No shell is involved. */
export interface GoalCheckCommand {
  readonly executable: string;
  readonly arguments: readonly string[];
}

/** `command` is run by the host after every turn; `person` is answered by the user. */
export type GoalCheckKind = 'command' | 'person';

export interface GoalCheckInput {
  readonly kind: GoalCheckKind;
  readonly text: string;
}

/** A check that did not pass, as the next turn is told about it. */
export interface GoalCheckFailure {
  readonly text: string;
  readonly detail: string;
}
