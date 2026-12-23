/** One row of the `/` list as the panel shows it. */
export interface SlashCommandOffer {
  readonly name: string;
  readonly description: string;
  /** True when it runs in the editor instead of being sent to a model. */
  readonly panel: boolean;
}
