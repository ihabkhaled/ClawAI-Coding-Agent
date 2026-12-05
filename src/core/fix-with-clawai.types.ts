/** A diagnostic the Problems panel already reports, ready for a quick fix. */
export interface FixWithClawAiDiagnosticInput {
  readonly kind: 'diagnostic';
  /** Workspace-relative, forward-slashed. */
  readonly path: string;
  /** One-based, matching what the editor and a compiler both report. */
  readonly line: number;
  readonly column: number;
  readonly endLine?: number;
  readonly endColumn?: number;
  /** The analyzer that produced it: `ts`, `eslint`. Absent when unreported. */
  readonly source?: string;
  readonly code?: string;
  readonly message: string;
}

/** A failed test, from whichever runner surfaced it. */
export interface FixWithClawAiFailedTestInput {
  readonly kind: 'failed-test';
  /** Workspace-relative, forward-slashed. */
  readonly path: string;
  /** One-based. Absent when the runner did not report a line. */
  readonly line?: number;
  readonly testName: string;
  readonly message: string;
}

export type FixWithClawAiInput = FixWithClawAiDiagnosticInput | FixWithClawAiFailedTestInput;

/** One-based start and end, the same shape a selection range already uses. */
export interface FixRunRange {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
}

/** What a fix run needs filled in: the file, the range, and the prompt. */
export interface FixRunRequest {
  readonly path: string;
  readonly range: FixRunRange;
  /** Carries the untrusted-data header; never the raw diagnostic text alone. */
  readonly message: string;
}

export type FixWithClawAiRefusal = 'empty-message' | 'unsafe-path';

export type FixWithClawAiResult =
  | { readonly ok: false; readonly refusal: FixWithClawAiRefusal }
  | { readonly ok: true; readonly request: FixRunRequest };
