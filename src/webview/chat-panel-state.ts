import { editorAccountUsageRows } from '../services/account-usage-wording';

import { toPublicChatState } from './chat-public-state';

import type { ExtensionSnapshot } from '../core/extension-state';

/** The public state plus the account usage rows, translated here where the editor's language is known. */
export function panelState(snapshot: ExtensionSnapshot) {
  return { ...toPublicChatState(snapshot), accountUsage: editorAccountUsageRows(snapshot) };
}
