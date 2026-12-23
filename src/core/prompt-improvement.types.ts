/** A draft split into the slash command, kept outside the model's reach, and the words to rewrite. */
export interface PromptDraft {
  /** The command and the white space after it, exactly as typed; empty when there is none. */
  readonly command: string;
  readonly body: string;
}

export type PromptImprovementProblem = 'unreadable' | 'altered';

export type PromptImprovement =
  | { readonly kind: 'improved'; readonly text: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: PromptImprovementProblem };

export interface ExactParts {
  /** Fenced and inline code. */
  readonly code: readonly string[];
  /** Mentions, links, paths and code names outside code. */
  readonly words: readonly string[];
}
