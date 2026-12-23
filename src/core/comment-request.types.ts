import type { ContextCandidate } from './context-collector';

/** `AI!` asks for a change, `AI?` asks a question. */
export type CommentRequestKind = 'ask' | 'change';

/** One comment that ends in a marker the user typed. Lines and columns are one-based. */
export interface CommentRequest {
  readonly kind: CommentRequestKind;
  /** The comment without its sign and marker. */
  readonly text: string;
  readonly line: number;
  readonly startColumn: number;
  /** Just after the marker. */
  readonly endColumn: number;
  /** False when any part of the comment was already there, pasted or completed. */
  readonly typedThroughout: boolean;
}

export interface CommentRequestTarget {
  readonly path: string;
  readonly request: CommentRequest;
}

/** The lines around a question; absent when the user excludes the file from context. */
export type CommentExcerpt = ContextCandidate;
