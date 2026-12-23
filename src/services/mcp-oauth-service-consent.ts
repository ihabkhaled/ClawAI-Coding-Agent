import * as vscode from 'vscode';

import { mcpCredentialProblem } from '../core/mcp/mcp-credential';

import type { McpClientSecretRequest, McpSignInRequest } from './mcp-oauth-service.types';

/**
 * Shows where the browser will go before it opens. Modal, so it cannot be missed
 * or answered by a timeout; closing it is a "no". New scopes are the server's own
 * words, already limited to plain characters, and all of them are shown.
 */
export async function confirmMcpSignIn(request: McpSignInRequest): Promise<boolean> {
  const { addedScopes, redirectUri, server, signInHost, url } = request;
  const proceed = vscode.l10n.t('Continue to sign-in');
  const address = new URL(url);
  const lines = [
    // Without the query, which may carry a key.
    vscode.l10n.t('Address: {0}', `${address.origin}${address.pathname}`),
    vscode.l10n.t('Your browser will open: {0}', signInHost),
    ...(addedScopes.length === 0
      ? []
      : [vscode.l10n.t('Additional permissions: {0}', addedScopes.join(', '))]),
    ...(redirectUri === undefined
      ? []
      : [vscode.l10n.t('Redirect address your provider must allow: {0}', redirectUri)]),
  ];
  const answer = await vscode.window.showWarningMessage(
    addedScopes.length === 0
      ? vscode.l10n.t('Sign in to the MCP server "{0}"?', server)
      : vscode.l10n.t('The MCP server "{0}" asks for more access', server),
    { modal: true, detail: lines.join('\n') },
    proceed,
  );
  return answer === proceed;
}

/** Asks for the client secret in a password box. A server a repository declared needs its trust. */
export async function askMcpClientSecret({
  clientId,
  server,
  tokenHost,
}: McpClientSecretRequest): Promise<string | undefined> {
  if (server.origin !== 'user' && !vscode.workspace.isTrusted) {
    throw new Error(
      `MCP server "${server.name}" is declared by this workspace, which is not trusted`,
    );
  }
  return vscode.window.showInputBox({
    title: vscode.l10n.t('Client secret for "{0}"', server.name),
    prompt: vscode.l10n.t(
      'The secret of client {0}. It is sent only to {1} and kept in the secret storage of this editor.',
      clientId,
      tokenHost,
    ),
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) =>
      mcpCredentialProblem(value.trim()) === undefined
        ? undefined
        : vscode.l10n.t('This is not a complete client secret.'),
  });
}
