/** The end of what a command printed, already safe to show. */
export interface CommandOutput {
  readonly output: string;
  readonly truncated: boolean;
  /** The command was left running, so there is nothing to show yet. */
  readonly background: boolean;
}

/** One line of a diff: the sign carries the meaning, never colour alone. */
export interface DiffLine {
  readonly sign: '+' | '-' | ' ' | '@';
  readonly text: string;
}

/** What an edit changed: counts always, lines unless the file may not be shown. */
export interface EditDiff {
  readonly added: number;
  readonly removed: number;
  readonly lines: readonly DiffLine[];
  readonly truncated: boolean;
}

/** The part of a prepared file operation a diff needs. */
export interface DiffSource {
  readonly operation: { readonly kind: string; readonly path: string };
  readonly before: { readonly kind: string; readonly text?: string };
  readonly afterText?: string;
}
