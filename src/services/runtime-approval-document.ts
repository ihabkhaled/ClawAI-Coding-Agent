import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { wrapForReview } from '../core/approval-card';
import { APPROVAL_NOT_SHOWABLE_MESSAGE } from '../core/approval-card.constants';
import { APPROVAL_PREVIEW_CHARACTERS } from '../core/process-tool.constants';

const REVIEW_SCHEME = 'clawai-approval';

/** What is open for review now. The provider exists only while something is. */
const openTexts = new Map<string, string>();
let registration: vscode.Disposable | undefined;

async function openReadOnly(text: string): Promise<vscode.Uri> {
  const uri = vscode.Uri.from({
    scheme: REVIEW_SCHEME,
    path: `/${randomUUID()}/${vscode.l10n.t('ClawAI approval, full text')}.txt`,
  });
  openTexts.set(uri.toString(), text);
  registration ??= vscode.workspace.registerTextDocumentContentProvider(REVIEW_SCHEME, {
    provideTextDocumentContent: (requested) => openTexts.get(requested.toString()) ?? '',
  });
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    if (document.getText().replaceAll('\r\n', '\n') !== text) {
      throw new Error(APPROVAL_NOT_SHOWABLE_MESSAGE);
    }
    await vscode.window.showTextDocument(document, { preserveFocus: true, preview: false });
    return uri;
  } catch {
    release(uri);
    throw new Error(APPROVAL_NOT_SHOWABLE_MESSAGE);
  }
}

function release(uri: vscode.Uri): void {
  openTexts.delete(uri.toString());
  if (openTexts.size > 0) return;
  registration?.dispose();
  registration = undefined;
}

/** Closes the review tab. The answer is already given, so a tab that stays open changes nothing. */
async function closeReview(uri: vscode.Uri): Promise<void> {
  try {
    const tabs = vscode.window.tabGroups.all
      .flatMap((group) => group.tabs)
      .filter(
        (tab) =>
          tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === uri.toString(),
      );
    if (tabs.length > 0) await vscode.window.tabGroups.close(tabs, true);
  } catch {
    // The person may have closed it first.
  } finally {
    release(uri);
  }
}

/**
 * Asks with text the card can show whole. Longer text opens in a read-only
 * document beside the card, which says so; if that cannot open, the call is
 * refused rather than approved half seen.
 */
export async function askWithFullText(
  text: string,
  ask: (preview: string) => Promise<boolean>,
): Promise<boolean> {
  if (text.length <= APPROVAL_PREVIEW_CHARACTERS) return ask(text);
  const uri = await openReadOnly(wrapForReview(text));
  try {
    const notice = vscode.l10n.t(
      'This is only the beginning. All {0} characters are open in a read-only document in the editor. Read it before you approve.',
      String(text.length),
    );
    const room = APPROVAL_PREVIEW_CHARACTERS - notice.length - 4;
    return await ask(`${notice}\n\n${text.slice(0, Math.max(0, room))}\n…`);
  } finally {
    await closeReview(uri);
  }
}
