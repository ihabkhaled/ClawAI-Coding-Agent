/** The already-translated, plain-text labels {@link renderAnswerRichSegments} escapes into its markup. */
export interface AnswerRichRenderLabels {
  /** Shown inside the canvas of a rich block while no offline renderer is wired in yet. */
  readonly mermaidPending: string;
  readonly mathPending: string;
  /** The `<summary>` text of the always-available "Show source" toggle. */
  readonly showSource: string;
}
