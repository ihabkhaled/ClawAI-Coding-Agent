import * as vscode from 'vscode';

import { MCP_CREDENTIAL_USERNAME_PATTERN } from '../core/mcp/mcp-credential.constants';
import { mcpRedirectAddress } from '../core/mcp/mcp-oauth';
import { PLATFORM_CATALOG } from '../core/platforms/platform-catalog';
import { platformInputProblem } from '../core/platforms/platform-server';
import { PLATFORM_CALLBACK_PORT } from '../core/platforms/platform-server.constants';

import {
  platformCategoryLabels,
  platformConfirmation,
  platformInputProblemText,
  platformPublisherLabel,
  platformStatusText,
  platformTargetLines,
} from './platform-connection-labels';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { PlatformCategory, PlatformEntry } from '../core/platforms/platform-catalog.types';
import type {
  PlatformInputValues,
  PlatformServerOptions,
} from '../core/platforms/platform-server.types';
import type { PlatformConnection } from './platform-connection-service.types';

const MAX_CLIENT_ID_LENGTH = 500;

interface PlatformItem extends vscode.QuickPickItem {
  readonly entry?: PlatformEntry;
}

interface ConnectionItem extends vscode.QuickPickItem {
  readonly connection: PlatformConnection;
}

/**
 * Rows whose sign-in and a first read have been tried end to end with a real
 * account. Every other row says "Not tested yet" in the list: the addresses
 * were checked against the vendor's pages, the sign-in was not. Add an id here
 * only after a recorded run.
 */
const SIGN_IN_TRIED: ReadonlySet<string> = new Set();

/** The vendor does not let ClawAI register itself, so the user registers an app first. */
function needsOwnApp(entry: PlatformEntry): boolean {
  return entry.signIn.kind === 'oauth' && entry.signIn.needsClientId;
}

function platformItems(connected: ReadonlySet<string>): PlatformItem[] {
  const labels = platformCategoryLabels();
  return (Object.keys(labels) as PlatformCategory[]).flatMap((category) => {
    const entries = PLATFORM_CATALOG.filter((entry) => entry.category === category).sort(
      (left, right) => left.name.localeCompare(right.name),
    );
    if (entries.length === 0) return [];
    return [
      { label: labels[category], kind: vscode.QuickPickItemKind.Separator },
      ...entries.map((entry) => ({
        label: entry.name,
        description: [
          platformPublisherLabel(entry.publisher),
          ...(connected.has(entry.id) ? [vscode.l10n.t('Added')] : []),
          ...(needsOwnApp(entry) ? [vscode.l10n.t('Needs your own app')] : []),
        ].join(' · '),
        // Catalogue text is a fixed English sentence, translated when the bundle has it.
        detail: SIGN_IN_TRIED.has(entry.id)
          ? vscode.l10n.t(entry.summary)
          : `${vscode.l10n.t(entry.summary)} · ${vscode.l10n.t('Not tested yet')}`,
        entry,
      })),
    ];
  });
}

export async function pickPlatform(
  connected: ReadonlySet<string>,
): Promise<PlatformEntry | undefined> {
  const picked = await vscode.window.showQuickPick(platformItems(connected), {
    title: vscode.l10n.t('Connect a Platform'),
    placeHolder: vscode.l10n.t('Search by name or by what it does'),
    matchOnDescription: true,
    matchOnDetail: true,
  });
  return picked?.entry;
}

/** The checked values, or undefined when the user backed out. */
export async function askPlatformInputs(
  entry: PlatformEntry,
): Promise<PlatformInputValues | undefined> {
  const values: Record<string, string> = {};
  for (const input of entry.inputs ?? []) {
    const value = await vscode.window.showInputBox({
      title: vscode.l10n.t('Connect {0}', entry.name),
      prompt: vscode.l10n.t(input.label),
      ...(input.placeholder === undefined ? {} : { placeHolder: input.placeholder }),
      ignoreFocusOut: true,
      validateInput: (typed) => {
        const problem = platformInputProblem(input, typed.trim());
        return problem === undefined
          ? undefined
          : platformInputProblemText(problem, input.placeholder);
      },
    });
    if (value === undefined) return undefined;
    values[input.id] = value.trim();
  }
  return values;
}

/** A client ID is public by design (OAuth 2.1 with PKCE), so it may live in the settings. */
async function askClientId(entry: PlatformEntry): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('Connect {0}', entry.name),
    prompt: vscode.l10n.t(
      'Client ID of the OAuth app you registered with {0}. Never paste a client secret here.',
      entry.name,
    ),
    ignoreFocusOut: true,
    validateInput: (typed) => {
      const id = typed.trim();
      if (id === '') return platformInputProblemText('missing');
      const usable = id.length <= MAX_CLIENT_ID_LENGTH && /^[\x21-\x7e]+$/u.test(id);
      return usable ? undefined : platformInputProblemText('pattern');
    },
  });
  return value?.trim();
}

async function openPage(url: string): Promise<void> {
  await vscode.env.openExternal(vscode.Uri.parse(url, true));
}

/** The user registers this exact address with the vendor before there is a client ID to type. */
async function showRedirectAddress(entry: PlatformEntry): Promise<boolean> {
  const address = mcpRedirectAddress(PLATFORM_CALLBACK_PORT);
  const proceed = vscode.l10n.t('I Have a Client ID');
  const copy = vscode.l10n.t('Copy Address');
  const documentation = vscode.l10n.t('Open Documentation');
  const detail = [
    vscode.l10n.t(
      'Register an app with {0} and give it exactly this redirect address:',
      entry.name,
    ),
    address,
    '',
    vscode.l10n.t('Documentation: {0}', entry.docsUrl),
  ].join('\n');
  for (;;) {
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t('{0} needs an OAuth app of your own', entry.name),
      { modal: true, detail },
      proceed,
      copy,
      documentation,
    );
    if (choice === copy) await vscode.env.clipboard.writeText(address);
    else if (choice === documentation) await openPage(entry.docsUrl);
    else return choice === proceed;
  }
}

/** Only whether there is a secret. The sign-in asks for it later, in a password box. */
async function askHasClientSecret(entry: PlatformEntry): Promise<boolean | undefined> {
  const items = [
    { label: vscode.l10n.t('No client secret'), hasSecret: false },
    { label: vscode.l10n.t('It has a client secret'), hasSecret: true },
  ];
  const picked = await vscode.window.showQuickPick(items, {
    title: vscode.l10n.t('Connect {0}', entry.name),
    placeHolder: vscode.l10n.t('Did {0} give your app a client secret?', entry.name),
  });
  return picked?.hasSecret;
}

async function askUsername(entry: PlatformEntry): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('Connect {0}', entry.name),
    prompt: vscode.l10n.t('Your user name at {0}. The token is asked for next.', entry.name),
    ignoreFocusOut: true,
    validateInput: (typed) => {
      if (typed.trim() === '') return platformInputProblemText('missing');
      const usable = MCP_CREDENTIAL_USERNAME_PATTERN.test(typed.trim());
      return usable ? undefined : platformInputProblemText('pattern');
    },
  });
  return value?.trim();
}

/** What the sign-in kind needs besides the inputs; undefined when the user backed out. */
export async function askPlatformSignIn(
  entry: PlatformEntry,
): Promise<PlatformServerOptions | undefined> {
  const { signIn } = entry;
  if (signIn.kind === 'token' && signIn.placement.in === 'basic') {
    const username = await askUsername(entry);
    return username === undefined ? undefined : { username };
  }
  if (signIn.kind !== 'oauth' || !signIn.needsClientId) return {};
  if (!(await showRedirectAddress(entry))) return undefined;
  const clientId = await askClientId(entry);
  if (clientId === undefined) return undefined;
  if (signIn.clientSecret !== 'optional') return { clientId };
  const hasClientSecret = await askHasClientSecret(entry);
  return hasClientSecret === undefined ? undefined : { clientId, hasClientSecret };
}

/** Shows exactly what will be written. Opening the documentation asks again afterwards. */
export async function confirmPlatform(
  entry: PlatformEntry,
  server: McpServerConfig,
): Promise<boolean> {
  const connect = vscode.l10n.t('Connect');
  const documentation = vscode.l10n.t('Open Documentation');
  for (;;) {
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t('Connect {0}?', entry.name),
      { modal: true, detail: platformConfirmation(entry, server) },
      connect,
      documentation,
    );
    if (choice !== documentation) return choice === connect;
    await openPage(entry.docsUrl);
  }
}

export async function pickConnection(
  connections: readonly PlatformConnection[],
  title: string,
): Promise<PlatformConnection | undefined> {
  const items: ConnectionItem[] = connections.map((connection) => ({
    label: connection.entry.name,
    description: connection.edited
      ? `${platformStatusText(connection)} · ${vscode.l10n.t('Changed by you')}`
      : platformStatusText(connection),
    detail: platformTargetLines(connection.server)[0] ?? '',
    connection,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    title,
    matchOnDescription: true,
    matchOnDetail: true,
  });
  return picked?.connection;
}

export type PlatformConnectionAction = 'disconnect' | 'documentation' | 'token';

export async function pickConnectionAction(
  connection: PlatformConnection,
): Promise<PlatformConnectionAction | undefined> {
  const items: (vscode.QuickPickItem & { readonly action: PlatformConnectionAction })[] = [
    ...(connection.server.credential === undefined
      ? []
      : [{ label: vscode.l10n.t('Enter Token'), action: 'token' as const }]),
    { label: vscode.l10n.t('Open Documentation'), action: 'documentation' },
    { label: vscode.l10n.t('Disconnect'), action: 'disconnect' },
  ];
  const picked = await vscode.window.showQuickPick(items, {
    title: `${connection.entry.name} · ${platformStatusText(connection)}`,
  });
  return picked?.action;
}

export async function openPlatformDocumentation(entry: PlatformEntry): Promise<void> {
  await openPage(entry.docsUrl);
}

export async function confirmDisconnect(connection: PlatformConnection): Promise<boolean> {
  const disconnect = vscode.l10n.t('Disconnect');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Disconnect {0}?', connection.entry.name),
    {
      modal: true,
      detail: [
        ...platformTargetLines(connection.server),
        ...(connection.edited
          ? [vscode.l10n.t('You wrote or changed this entry yourself. It will be deleted.')]
          : []),
        vscode.l10n.t(
          'This removes the server from your settings and the saved sign-in from this computer. To end the access fully, also revoke it on the platform.',
        ),
      ].join('\n'),
    },
    disconnect,
  );
  return choice === disconnect;
}
