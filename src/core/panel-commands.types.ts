/** A slash command that runs one of the extension's own commands instead of asking a model. */
export interface PanelCommand {
  /** What the user types after the slash. */
  readonly name: string;
  /** The VS Code command it runs. Fixed here: never taken from a file, a plugin or a model. */
  readonly command: string;
  /** A fixed argument for that command. Nothing the user typed is ever passed on. */
  readonly argument?: string;
}
