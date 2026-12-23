import type { ProviderCircuit } from '../core/provider-circuit.types';
import type { HeadlessRunReport, HeadlessStreamEvent } from '../headless/headless-session.types';
import type { AgentRunOptions } from './agent-sdk.types';
import type { ResolvedModel } from './model-fallback';

/** What an attempt shares with the loop, so a thrown error still says which model was on. */
export interface AttemptProgress {
  /** The model the latest attempt actually started on. */
  used: ResolvedModel;
  /** Fallbacks not yet used; empty until an attempt has started. */
  rest: ResolvedModel[];
}

/** What the next attempt runs, and on which model. */
export interface AttemptStep {
  readonly target: ResolvedModel;
  readonly candidates: ResolvedModel[];
  readonly prompt: string;
}

export interface AttemptInput extends AttemptStep {
  readonly timeLeftMs: () => number;
  readonly progress: AttemptProgress;
}

export interface AttemptOutcome {
  readonly report: HeadlessRunReport;
  readonly runId: string;
  readonly threadId: string;
  /** The run's failed ending was held back, because another model or a retry can take over. */
  readonly swallowed: boolean;
  /** The ending that was held back; shown when nothing took over after all. */
  readonly held?: HeadlessStreamEvent | undefined;
}

export interface FallbackConfig extends Pick<
  AgentRunOptions,
  'prompt' | 'signal' | 'onModelFallback' | 'onProviderRetry' | 'onProviderPaused' | 'sleep'
> {
  readonly primary: ResolvedModel;
  readonly fallbacks: AgentRunOptions['fallbackModels'];
  readonly deadlineMs: number;
  readonly now: () => number;
  /** Receives a held-back ending that turned out to be the run's real one. */
  readonly onHeldEnding?: ((event: HeadlessStreamEvent) => void) | undefined;
  /** Defaults to the one this process shares. */
  readonly circuit?: ProviderCircuit | undefined;
}
