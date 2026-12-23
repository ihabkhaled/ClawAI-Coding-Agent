/** Which other coding agent left the file. */
export type ImportSourceId = 'claude-code' | 'gemini-cli';

export type ImportKind = 'skill' | 'command' | 'sub-agent' | 'mcp-server';

/** Whose files they are: this project's, or the person's own home folder. */
export type ImportScope = 'project' | 'user';

/**
 * Why a note is shown next to an item. A code and not a sentence: the panel
 * and the command line each say it in their own words.
 */
export type ImportNoteCode = 'permissions-dropped' | 'secrets-dropped';

/** Why something could not be imported at all. */
export type ImportSkipCode = 'invalid' | 'runs-shell' | 'unsupported' | 'secret-in-command';

export type ImportWrite =
  | {
      readonly kind: 'file';
      readonly area: ImportScope;
      readonly directory: 'skills' | 'agents';
      readonly fileName: string;
      readonly content: string;
    }
  | {
      readonly kind: 'mcp';
      readonly name: string;
      readonly entry: Readonly<Record<string, unknown>>;
    };

export interface ImportCandidate {
  readonly id: string;
  readonly source: ImportSourceId;
  readonly kind: ImportKind;
  readonly scope: ImportScope;
  /** The name it will have here. */
  readonly name: string;
  /** Where it was found, relative to the project or `~`. */
  readonly from: string;
  /** Where it will be written, relative to the project or `~`. */
  readonly target: string;
  /** The first lines of what will be written. Secret values are already gone. */
  readonly preview: string;
  readonly notes: readonly ImportNoteCode[];
  readonly write: ImportWrite;
}

export interface ImportSkipped {
  readonly from: string;
  readonly code: ImportSkipCode;
}

/** Everything found, before anything is written. */
export interface ImportScan {
  readonly candidates: readonly ImportCandidate[];
  readonly skipped: readonly ImportSkipped[];
  /** Files that declare hooks. They are never imported. */
  readonly hookFiles: readonly string[];
}

/** One file as the reader hands it over: already bounded, never a link. */
export interface ImportSourceFile {
  readonly scope: ImportScope;
  /** Relative to the project or `~`, with `/`. */
  readonly path: string;
  readonly content: string;
}

export interface ImportConversion {
  readonly candidates: readonly ImportCandidate[];
  readonly skipped: readonly ImportSkipped[];
  readonly hookFiles: readonly string[];
}

/** The state of one item after a plan is checked against what is already there. */
export interface ImportPlanItem {
  readonly candidate: ImportCandidate;
  /** The name is taken already. Nothing is overwritten. */
  readonly clash: boolean;
}

export type ImportClashChoice = 'rename' | 'skip';

/** What `applyImport` wrote, so `undoImport` can take exactly that back. */
export interface ImportReceipt {
  readonly version: 1;
  readonly files: readonly ImportReceiptFile[];
  readonly mcp: readonly ImportReceiptMcp[];
}

export interface ImportReceiptFile {
  readonly area: ImportScope;
  readonly directory: 'skills' | 'agents';
  readonly fileName: string;
  readonly sha256: string;
}

export interface ImportReceiptMcp {
  readonly name: string;
  /** SHA-256 of the JSON written, so a changed entry is left alone. */
  readonly sha256: string;
  /** The file did not exist before this import. */
  readonly createdFile: boolean;
}

export interface ImportOutcome {
  readonly written: number;
  readonly skipped: number;
}

export interface UndoOutcome {
  readonly removed: number;
  readonly kept: number;
}
