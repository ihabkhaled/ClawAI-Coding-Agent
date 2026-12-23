import { randomBytes } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import { codePageHtml } from '../core/code-page-html';

import { withFailureNotice } from './command-failure-notice';

import type { CodePage } from '../core/code-page.types';
import type { CodePageContent, CodePageTarget } from './code-page-panels.types';

const PANEL_TYPE = 'clawAI.codePage';
const position = z.number().int().min(0).max(10_000);
const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready') }).strict(),
  z.object({ type: z.literal('open'), index: position }).strict(),
  z.object({ type: z.literal('action'), index: position }).strict(),
]);

async function openTarget(target: CodePageTarget, page: vscode.WebviewPanel): Promise<void> {
  const at = new vscode.Position(target.line - 1, 0);
  // Beside the page, so the page stays in view.
  const viewColumn =
    page.viewColumn === undefined || page.viewColumn === vscode.ViewColumn.One
      ? vscode.ViewColumn.Beside
      : vscode.ViewColumn.One;
  try {
    await vscode.window.showTextDocument(target.uri, {
      viewColumn,
      selection: new vscode.Range(at, at),
    });
  } catch (error: unknown) {
    throw new Error(vscode.l10n.t('That file cannot be opened any more.'), { cause: error });
  }
}

/**
 * Read-only pages about code. The webview is set up as the pairing panel is: no local files, a
 * nonce for the one script, nothing from the network. It can send back a number and nothing else.
 */
export class CodePagePanels implements vscode.Disposable {
  private readonly open = new Set<vscode.WebviewPanel>();

  show({ page, targets, actions }: CodePageContent): void {
    const content: CodePage = { ...page, actions: actions.map(({ label }) => label) };
    const panel = vscode.window.createWebviewPanel(
      PANEL_TYPE,
      page.title,
      vscode.ViewColumn.Beside,
      { enableScripts: true, localResourceRoots: [] },
    );
    this.open.add(panel);
    panel.onDidDispose(() => {
      this.open.delete(panel);
    });
    // Listening before the page exists, or its first message could be missed.
    panel.webview.onDidReceiveMessage((message: unknown) => {
      const parsed = messageSchema.safeParse(message);
      if (!parsed.success) return;
      if (parsed.data.type === 'ready') {
        // Sent again each time a hidden page is shown, because VS Code reloads it.
        void panel.webview.postMessage({ type: 'page', page: content });
        return;
      }
      if (parsed.data.type === 'action') {
        const action = actions[parsed.data.index];
        if (action !== undefined) void withFailureNotice(action.run);
        return;
      }
      const target = targets[parsed.data.index];
      if (target !== undefined) void withFailureNotice(() => openTarget(target, panel));
    });
    panel.webview.html = codePageHtml({
      nonce: randomBytes(16).toString('base64'),
      title: page.title,
      language: vscode.env.language,
      rightsReserved: vscode.l10n.t('All rights reserved.'),
    });
  }

  dispose(): void {
    for (const panel of [...this.open]) panel.dispose();
    this.open.clear();
  }
}
