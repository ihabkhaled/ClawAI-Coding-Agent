/** A file a test runner's output names, exactly as printed: relative or absolute. */
export interface FailureLocation {
  readonly path: string;
  /** One-based. Absent when the output named the file without a line. */
  readonly line?: number;
}
