import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { SafeEditService } from './safe-edit-service';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

export interface RunChangeSources {
  readonly state: Pick<ExtensionState, 'subscribe'>;
  readonly logger: Pick<OutputLogger, 'warn'>;
  readonly safeEdits: Pick<SafeEditService, 'onDidApply'>;
  readonly studio: Pick<VscodeRuntimeStudio, 'externalOutputs' | 'files' | 'transactions'>;
  /** The last run has ended and it changed files. */
  readonly runEnded: () => void;
}
