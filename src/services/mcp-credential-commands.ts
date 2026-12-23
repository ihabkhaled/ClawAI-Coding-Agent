import * as vscode from 'vscode';

import { mcpCredentialProblem } from '../core/mcp/mcp-credential';
import {
  MCP_CREDENTIAL_MAX_LENGTH,
  MCP_CREDENTIAL_MIN_LENGTH,
} from '../core/mcp/mcp-credential.constants';
import { redactText } from '../core/redaction';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { McpCredentialCommandDependencies } from './mcp-credential-commands.types';
import type { McpCredentialService } from './mcp-credential-service';

function problemText(value: string): string | undefined {
  const problem = mcpCredentialProblem(value.trim());
  if (problem === undefined) return undefined;
  if (problem === 'empty') return vscode.l10n.t('Paste the token.');
  if (problem === 'too-short') {
    return vscode.l10n.t('A token has at least {0} characters.', String(MCP_CREDENTIAL_MIN_LENGTH));
  }
  if (problem === 'too-long') {
    return vscode.l10n.t('A token has at most {0} characters.', String(MCP_CREDENTIAL_MAX_LENGTH));
  }
  return vscode.l10n.t('A token has no spaces, line breaks or special letters.');
}

/**
 * Shows exactly where the token will go, then asks for it in a password box and
 * saves it. True when a token was saved; false when the user backed out.
 */
export async function askForMcpToken(
  server: McpServerConfig,
  credentials: Pick<McpCredentialService, 'set'>,
  describe: (server: McpServerConfig) => string,
): Promise<boolean> {
  const proceed = vscode.l10n.t('Enter Token');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Save a token for the MCP server "{0}"?', server.name),
    {
      modal: true,
      detail: `${describe(server)}\n\n${vscode.l10n.t('Your token will be sent only to this server. If its address or command changes, you must enter the token again.')}`,
    },
    proceed,
  );
  if (choice !== proceed) return false;
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('Token for "{0}"', server.name),
    prompt: vscode.l10n.t('The token is kept in the secret storage of this editor only.'),
    password: true,
    ignoreFocusOut: true,
    validateInput: problemText,
  });
  if (value === undefined) return false;
  await credentials.set(server, value);
  return true;
}

async function pickServer(
  deps: McpCredentialCommandDependencies,
  requested: unknown,
): Promise<McpServerConfig | undefined> {
  if (typeof requested === 'string') return deps.registry.server(requested);
  const { servers } = await deps.registry.servers();
  const items = servers
    .filter((server) => server.tokenRequired === true)
    .map((server) => ({ label: server.name, description: redactText(server.target) }));
  if (items.length === 0) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('No configured MCP server signs in with a token.'),
    );
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: vscode.l10n.t('Choose an MCP server'),
  });
  return picked === undefined ? undefined : deps.registry.server(picked.label);
}

async function saveToken(
  deps: McpCredentialCommandDependencies,
  requested: unknown,
): Promise<void> {
  const server = await pickServer(deps, requested);
  if (server === undefined) return;
  if (!(await askForMcpToken(server, deps.credentials, deps.describe))) return;
  await vscode.window.showInformationMessage(
    vscode.l10n.t('The token for "{0}" was saved.', server.name),
  );
}

async function removeToken(
  deps: McpCredentialCommandDependencies,
  requested: unknown,
): Promise<void> {
  const server = await pickServer(deps, requested);
  if (server === undefined) return;
  await deps.credentials.delete(server);
  await vscode.window.showInformationMessage(
    vscode.l10n.t('The token for "{0}" was removed from this editor.', server.name),
  );
}

/** Save and remove a token. Both take an optional server name as their argument. */
export function registerMcpCredentialCommands(
  deps: McpCredentialCommandDependencies,
): vscode.Disposable[] {
  const command = (
    id: string,
    run: (deps: McpCredentialCommandDependencies, requested: unknown) => Promise<void>,
  ): vscode.Disposable =>
    vscode.commands.registerCommand(id, async (requested: unknown) => {
      try {
        await run(deps, requested);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        await vscode.window.showErrorMessage(redactText(message));
      }
    });
  return [command('clawAI.saveMcpToken', saveToken), command('clawAI.removeMcpToken', removeToken)];
}
