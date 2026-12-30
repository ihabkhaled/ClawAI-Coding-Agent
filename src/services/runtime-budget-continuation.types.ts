import type { TaskProgress } from '../core/agent-tasks';
import type { RuntimeStudioInput } from './runtime-studio.types';

/** The part of the execution dependencies a continuation replaces. */
export interface ContinuationDependencies {
  readonly input: RuntimeStudioInput;
  /** The agent's own task list, when this run may read it. */
  readonly tasks?: () => TaskProgress;
  /** How many more runs a request may start by itself; the panel's default otherwise. */
  readonly autoContinueMax?: () => number;
}
