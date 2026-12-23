/** What the line that opens a code block says about its code. Written by the model: a hint only. */
export interface CodeBlockTarget {
  /** A safe path relative to the workspace folder. */
  readonly path?: string;
  /** A VS Code language id that may or may not be installed. */
  readonly language?: string;
}
