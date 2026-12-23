import type { PipedInputLimits } from './piped-input.types';

export const PIPED_INPUT_LIMITS: PipedInputLimits = {
  firstByteMs: 3_000,
  totalMs: 600_000,
  totalBytes: 100_000_000,
};

/** The runtime refuses a prompt over 32,768 bytes; the rest is room for what the runner adds. */
export const HEADLESS_PROMPT_BYTES = 28_000;

/** The most piped text one run carries. */
export const PIPED_INPUT_MAX_BYTES = 24_000;

/** Less room than this is not worth sending: the prompt itself is too long. */
export const PIPED_INPUT_MIN_BYTES = 1_000;

/** What `promptWithPipedText` adds around the text: the instruction line and the two marks. */
export const PIPED_WRAPPER_BYTES = 600;
