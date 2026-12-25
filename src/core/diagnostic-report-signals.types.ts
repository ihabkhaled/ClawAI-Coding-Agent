import type { DiagnosticFailureText } from './diagnostic-report-context.types';
import type { RuntimeEvent } from './runtime/runtime-protocol.schemas';
import type { ToolDefinition } from './runtime/runtime-tool-contracts';

/** The only failures a report can describe. */
export type DiagnosticFailureKind =
  'run-failed' | 'run-stalled' | 'retries-exhausted' | 'tool-arguments-invalid';

/**
 * One failure, as typed facts. There is no error message, path, argument or run
 * id here, so nothing downstream can send one by mistake.
 */
export interface DiagnosticFailure {
  readonly kind: DiagnosticFailureKind;
  /** A platform code such as `RUNTIME_STREAM_IDLE`, already checked against the allowed shape. */
  readonly code: string;
  /** A name from the built-in tool catalogue. */
  readonly toolName?: string;
  /** Which try this was, from 1. */
  readonly attempt: number;
  readonly retryable: boolean;
  /** Built by `failureText`: fixed words and our own function names. */
  readonly text: DiagnosticFailureText;
}

/** What went right since the last send, as numbers only. */
export interface DiagnosticCounts {
  readonly runsSucceeded: number;
  readonly toolsSucceeded: number;
}

export interface DiagnosticTrackerDependencies {
  readonly onFailure: (failure: DiagnosticFailure) => void;
  readonly definitions: () => readonly ToolDefinition[];
  readonly now: () => number;
  /** Where our own code runs from; only tests set it. */
  readonly bundlePath?: string;
}

/** A run ending decided in this window, which the backend's event stream never carries. */
export type LocalRunEnding =
  | { readonly kind: 'event'; readonly event: RuntimeEvent }
  | { readonly kind: 'thrown'; readonly runId: string | undefined; readonly error: unknown };

export type LocalRunEndingListener = (ending: LocalRunEnding) => void;
