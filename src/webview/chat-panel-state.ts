import { editorAccountUsageRows } from '../services/account-usage-wording';

import { toPublicChatState } from './chat-public-state';

import type { ExtensionSnapshot } from '../core/extension-state';

/**
 * The public state plus the account usage rows, translated here where the
 * editor's language is known. A tab passes `ownsRun` and gets only its own
 * conversation's runs; the sidebar oversees the window and gets them all. The
 * runtime ledger holds every finished run's summaries and no panel reads it, so
 * it is not sent.
 */
export function panelState(snapshot: ExtensionSnapshot, ownsRun?: (requestId: string) => boolean) {
  const state = { ...toPublicChatState(snapshot), runtime: undefined };
  const accountUsage = editorAccountUsageRows(snapshot);
  if (ownsRun === undefined) return { ...state, accountUsage };
  const agentRuns = Object.fromEntries(
    Object.entries(state.agentRuns).filter(([requestId]) => ownsRun(requestId)),
  );
  return { ...state, agentRun: Object.values(agentRuns).at(-1), agentRuns, accountUsage };
}
