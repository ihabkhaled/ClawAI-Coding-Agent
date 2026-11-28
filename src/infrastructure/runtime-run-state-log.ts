import { RuntimeRunStateShadow } from '../core/runtime/runtime-run-state-shadow';
import { RUNTIME_SHADOW_LOG_MESSAGE } from '../core/runtime/runtime-run-state-shadow.constants';

import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from './output-logger';

/** Sends the run-state shadow's disagreements to the redacting output channel. */
export function logRunStateDisagreements(
  state: Pick<ExtensionState, 'shadowRunState'>,
  logger: Pick<OutputLogger, 'warn'>,
): void {
  state.shadowRunState(
    new RuntimeRunStateShadow((disagreement) => {
      logger.warn(RUNTIME_SHADOW_LOG_MESSAGE, disagreement);
    }),
  );
}
