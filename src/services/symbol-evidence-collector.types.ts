import type { SymbolEvidence } from '../core/symbol-explanation.types';
import type { CheckedFileReader } from './checked-files.types';
import type * as vscode from 'vscode';

export interface FoundPlace {
  readonly uri: vscode.Uri;
  /** 1-based. */
  readonly line: number;
  /** The first and last line to read, when they are known. */
  readonly from?: number;
  readonly to?: number;
}

export interface SymbolEvidenceRequest {
  readonly document: vscode.TextDocument;
  readonly position: vscode.Position;
  readonly selection: vscode.Selection;
  readonly name: string;
  readonly files: Pick<CheckedFileReader, 'read'>;
  /** Undefined for a file outside the selected folder. */
  readonly relativePath: (uri: vscode.Uri) => string | undefined;
  readonly signal: AbortSignal;
}

export interface CollectedSymbol {
  readonly evidence: SymbolEvidence;
  /** The file behind each place id. */
  readonly uris: ReadonlyMap<string, vscode.Uri>;
}
