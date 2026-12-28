import type { RuntimeStudioInput } from './runtime-studio.types';

/** The part of the execution dependencies a continuation replaces. */
export interface ContinuationDependencies {
  readonly input: RuntimeStudioInput;
}
