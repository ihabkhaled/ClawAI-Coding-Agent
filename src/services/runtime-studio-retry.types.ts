import type { ProviderCircuit } from '../core/provider-circuit.types';
import type { RuntimeStudioInput } from './runtime-studio.types';

/** The part of the execution dependencies a retry reads and replaces. */
export interface RetryDependencies {
  readonly input: RuntimeStudioInput;
}

/** Waits, and returns early when the signal aborts. */
export type RetryWait = (ms: number, signal: AbortSignal) => Promise<void>;

export interface ProviderRetryContext {
  /** The user's own request, without any continuation text. */
  readonly task: string;
  /** `provider/model`, for the notice. */
  readonly model: string;
  /** Absent when the router chose: no one provider can then be held responsible. */
  readonly provider: string | undefined;
  readonly circuit: ProviderCircuit;
  readonly wait: RetryWait;
}
