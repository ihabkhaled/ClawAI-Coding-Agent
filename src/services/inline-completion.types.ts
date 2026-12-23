import type { ModelHelper } from './feature-host.types';

/** Why inline completion is, or is not, listening to typing right now. */
export type InlineCompletionState =
  'no-model' | 'off' | 'on' | 'paused' | 'untrusted' | 'zero-retention';

export interface InlineCompletionProviderParts {
  readonly models: ModelHelper;
  /** The model that may be asked at this moment, or undefined when nothing may be sent. */
  readonly modelKey: () => string | undefined;
  readonly excludes: () => readonly string[];
  /** Counts one request against today's cap; false when the cap is reached. */
  readonly reserve: () => Promise<boolean>;
  /** The plan or credit refused; asking again cannot help. */
  readonly refused: () => void;
  readonly log: (message: string) => void;
}
