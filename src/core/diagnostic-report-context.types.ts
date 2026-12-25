import type {
  DIAGNOSTIC_ERROR_CLASSES,
  DIAGNOSTIC_RUN_STEPS,
} from './diagnostic-report-context.constants';

export type DiagnosticErrorClass = (typeof DIAGNOSTIC_ERROR_CLASSES)[number];

export type DiagnosticRunStep = (typeof DIAGNOSTIC_RUN_STEPS)[number];

export interface DiagnosticFrame {
  readonly name: string;
  /** `line:column` in the shipped bundle. */
  readonly position: string;
}

export interface DiagnosticFailureContext {
  /** Read for its class and our own frames only, never for its message. */
  readonly error: unknown;
  readonly step: DiagnosticRunStep;
  /** Replaced by tests; unbundled code is not in one file. */
  readonly bundlePath?: string | undefined;
}

/** The three optional wire fields a failure may fill. */
export interface DiagnosticFailureText {
  readonly message: string;
  readonly log_tail?: string;
  readonly stack_fingerprint?: string;
}
