/** The narrow read of settings the ClawAI CodeLens provider needs. */
export interface ClawAiCodeLensSettings {
  /** Whether the person turned the CodeLens entry points on. Off by default. */
  isCodeLensEnabled(): boolean;
}
