import type { FixRunRequest } from '../core/fix-with-clawai.types';

/**
 * What `fixWithClawAi` needs from the extension.
 *
 * `openRun` is deliberately the only way this reaches a run: the command
 * does not call `runEditWorkflow` or any coordinator method itself, so the
 * later wave that wires a context mode and a run kind for this request can
 * do so without this file or its tests changing.
 */
export interface FixWithClawAiDependencies {
  readonly workspaceTrusted: () => boolean;
  readonly openRun: (request: FixRunRequest) => Promise<void>;
}
