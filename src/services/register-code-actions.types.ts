/** The existing ClawAI commands a code action is allowed to dispatch to. */
export type ClawAiCodeActionCommand =
  'clawAI.askSelection' | 'clawAI.generateTests' | 'clawAI.generateDocs';

/** One ClawAI code action: a lightbulb entry that runs an existing command. */
export interface ClawAiCodeActionDefinition {
  readonly command: ClawAiCodeActionCommand;
  readonly title: string;
}
