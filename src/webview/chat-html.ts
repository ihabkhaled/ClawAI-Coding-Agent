import { randomBytes } from 'node:crypto';

import * as vscode from 'vscode';

import { CHAT_EXTRAS } from './chat-extras';
import { renderChatMarkup } from './chat-markup';

/** The only folders a chat webview may load files from. */
export function localResourceRoots(extensionUri: vscode.Uri): vscode.Uri[] {
  return [
    vscode.Uri.joinPath(extensionUri, 'media'),
    vscode.Uri.joinPath(extensionUri, 'resources'),
  ];
}

export function chatHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const nonce = randomBytes(24).toString('base64url');
  const uri = (...path: string[]): string =>
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, ...path)).toString();
  return renderChatMarkup({
    cspSource: webview.cspSource,
    language: vscode.env.language,
    logoUri: uri('resources', 'icon.png'),
    nonce,
    scriptUri: uri('media', 'chat.js'),
    styleUri: uri('media', 'chat.css'),
    extras: CHAT_EXTRAS.map(({ id }) => ({
      scriptUri: uri('media', 'extras', `${id}.js`),
      styleUri: uri('media', 'extras', `${id}.css`),
    })),
    translate: (message) => vscode.l10n.t(message),
  });
}
