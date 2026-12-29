import { modelSelectionLabel } from '../services/agent-coordinator-prompts';

import type { ModelCatalogEntry } from '../core/model-catalog';
import type { PromptMessage } from './chat-inbound-message';

/**
 * The turn a panel did not type itself. A prompt sent from the sidebar runs in a
 * new tab, and that tab ignores every event of a request it has no turn for, so
 * it would stay on the welcome screen.
 */
export function promptTurnMessage(request: PromptMessage, models: ModelCatalogEntry[]) {
  const modelKeys = request.type === 'compare' ? request.modelKeys : [request.modelKey];
  return {
    type: 'commandTurn',
    requestId: request.requestId,
    content: request.content,
    modelLabel: modelKeys.map((key) => modelSelectionLabel(models, key)).join(' · '),
    attachments: request.attachments,
  };
}
