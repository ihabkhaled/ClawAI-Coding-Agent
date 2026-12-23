/** How much piped text to keep, and whether to wait for it. */
export interface PipedInputRequest {
  /** The newest bytes kept; older ones are dropped. */
  readonly maxBytes: number;
  /** `--stdin`: wait for the first byte instead of giving up after a few seconds. */
  readonly wait: boolean;
}

/** The waits and ceilings behind a request; replaced in tests. */
export interface PipedInputLimits {
  readonly firstByteMs: number;
  readonly totalMs: number;
  readonly totalBytes: number;
}

export type PipedInput =
  /** Standard input ended with nothing in it, or the run was cancelled. */
  | { readonly kind: 'none' }
  /** It stayed open and nothing arrived in time. */
  | { readonly kind: 'silent' }
  | { readonly kind: 'refused'; readonly message: string }
  | { readonly kind: 'text'; readonly text: string; readonly cut: boolean };
