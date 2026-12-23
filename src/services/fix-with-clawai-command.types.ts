import type { FixRunRequest } from '../core/fix-with-clawai.types';

/**
 * What `fixWithClawAi` needs from the extension.
 *
 * `openRun` is deliberately the only way this reaches a run: the command
 * does not call any coordinator method itself. In production it is
 * `openFixRun` (`open-fix-run.ts`), the one place a fix run is started.
 */
export interface FixWithClawAiDependencies {
  readonly workspaceTrusted: () => boolean;
  readonly openRun: (request: FixRunRequest) => Promise<void>;
}
