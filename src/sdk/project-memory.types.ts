/**
 * Where a suggested note's text came from.
 *
 * Only `'final-answer'` may ever create a suggestion: a tool result, a
 * fetched web page, a pull request, or the model's own intermediate
 * reasoning can all contain text that looks like an instruction to remember
 * something, and none of them may turn into a note on their own (memory
 * poisoning).
 */
export type MemorySuggestionSource =
  'final-answer' | 'tool-result' | 'web' | 'pull-request' | 'reasoning';

/** Why a suggestion was refused before it ever reached the user for review. */
export type MemoryRefusalReason =
  'not-final-answer' | 'zero-retention' | 'empty' | 'too-long' | 'secret-shaped';

/** A candidate note, not yet shown to the user and not yet saved. */
export interface MemorySuggestionInput {
  readonly text: string;
  readonly source: MemorySuggestionSource;
  /** Whether the current run has zero data retention on. */
  readonly zeroRetention: boolean;
}

/**
 * The gate's verdict. `accepted` only means the suggestion may be shown to
 * the user for them to accept or reject; nothing is saved until they do.
 */
export type MemorySuggestionResult =
  | { readonly accepted: true; readonly text: string }
  | { readonly accepted: false; readonly reason: MemoryRefusalReason };

/** One project-memory note the user accepted, word for word. */
export interface ProjectMemoryNote {
  readonly id: number;
  readonly text: string;
  readonly createdAt: string;
}

/** What the project-memory file holds. */
export interface ProjectMemoryFile {
  readonly version: 1;
  readonly nextId: number;
  readonly notes: readonly ProjectMemoryNote[];
}

/** The accepted project-memory notes of one workspace, in memory and on disk. */
export interface ProjectMemoryStore {
  list(): readonly ProjectMemoryNote[];
  add(text: string): ProjectMemoryNote;
  replace(id: number, text: string): ProjectMemoryNote;
  remove(id: number): void;
  clear(): void;
}

/** Where a store lives and whether it may ever write to disk right now. */
export interface ProjectMemoryStoreOptions {
  readonly workspace: string;
  /** Directory of the CLI's state; `undefined` keeps notes in memory only. */
  readonly stateDirectory: string | undefined;
  /** Read on every call: a note must never be saved while this is true. */
  readonly zeroRetention: () => boolean;
}
