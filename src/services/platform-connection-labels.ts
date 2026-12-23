import * as vscode from 'vscode';

import { mcpRedirectAddress } from '../core/mcp/mcp-oauth';
import { MAX_MCP_SERVERS } from '../core/mcp/mcp.constants';
import { platformTarget } from '../core/platforms/platform-server';
import { MAX_PLATFORM_INPUT_LENGTH } from '../core/platforms/platform-server.constants';
import { redactText } from '../core/redaction';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type {
  PlatformCategory,
  PlatformEntry,
  PlatformPublisher,
  PlatformSignIn,
} from '../core/platforms/platform-catalog.types';
import type { PlatformInputProblem } from '../core/platforms/platform-server.types';
import type { PlatformConnection, PlatformRefusal } from './platform-connection-service.types';

/** Group headings of the picker, in the order they are shown. */
export function platformCategoryLabels(): Readonly<Record<PlatformCategory, string>> {
  return {
    'code-hosting': vscode.l10n.t('Code hosting'),
    'ci-cd': vscode.l10n.t('Builds and delivery'),
    'project-management': vscode.l10n.t('Project management'),
    documents: vscode.l10n.t('Documents and notes'),
    communication: vscode.l10n.t('Communication'),
    design: vscode.l10n.t('Design'),
    diagrams: vscode.l10n.t('Diagrams'),
    cloud: vscode.l10n.t('Cloud'),
    database: vscode.l10n.t('Databases'),
    observability: vscode.l10n.t('Monitoring'),
    security: vscode.l10n.t('Security'),
    testing: vscode.l10n.t('Testing'),
    'data-analytics': vscode.l10n.t('Data and analytics'),
    'payments-crm': vscode.l10n.t('Payments and customers'),
    'ai-ml': vscode.l10n.t('AI and machine learning'),
    'developer-tools': vscode.l10n.t('Developer tools'),
  };
}

export function platformPublisherLabel(publisher: PlatformPublisher): string {
  return publisher === 'vendor'
    ? vscode.l10n.t('Published by the vendor')
    : vscode.l10n.t('Published by the community');
}

function signInLabel(signIn: PlatformSignIn): string {
  if (signIn.kind === 'none') return vscode.l10n.t('No sign-in through ClawAI');
  if (signIn.kind === 'token') {
    return signIn.placement.in === 'basic'
      ? vscode.l10n.t('A user name and a token you create at {0}', signIn.createUrl)
      : vscode.l10n.t('A token you create at {0}', signIn.createUrl);
  }
  return signIn.needsClientId
    ? vscode.l10n.t('In your browser, with a client ID you register')
    : vscode.l10n.t('In your browser');
}

export function platformInputProblemText(problem: PlatformInputProblem, example?: string): string {
  if (problem === 'missing') return vscode.l10n.t('Enter a value.');
  if (problem === 'too-long') {
    return vscode.l10n.t('Use at most {0} characters.', String(MAX_PLATFORM_INPUT_LENGTH));
  }
  const base = vscode.l10n.t('This value does not have the expected form.');
  return example === undefined || example === ''
    ? base
    : `${base} ${vscode.l10n.t('Expected something like {0}.', example)}`;
}

export function platformRefusalText(name: string, refusal: PlatformRefusal): string {
  switch (refusal.code) {
    case 'already-connected':
      return vscode.l10n.t('{0} is already connected. Disconnect it first to change it.', name);
    case 'name-taken':
      return vscode.l10n.t(
        'Your settings already have your own server with the name used for {0}. It was not changed. Rename or remove it to connect this platform.',
        name,
      );
    case 'full':
      return vscode.l10n.t(
        'You already have {0} servers, which is the most ClawAI can use. Disconnect one, then try again.',
        String(MAX_MCP_SERVERS),
      );
    case 'untrusted':
      return vscode.l10n.t(
        '{0} runs a program on this computer, so it needs a trusted workspace.',
        name,
      );
    case 'policy':
      return vscode.l10n.t(
        'Your organization does not allow {0}: {1}',
        name,
        redactText(refusal.detail),
      );
    case 'setting-invalid':
      return vscode.l10n.t(
        'Your clawAI.mcpServers setting has a mistake, so nothing was changed. Fix it first: {0}',
        redactText(refusal.detail),
      );
  }
}

export function platformStatusText(connection: PlatformConnection): string {
  const { entry, status } = connection;
  if (status.kind === 'refused') return platformRefusalText(entry.name, status.refusal);
  if (status.kind === 'ready') return vscode.l10n.t('Connected');
  return entry.signIn.kind === 'token'
    ? vscode.l10n.t('Needs a token')
    : vscode.l10n.t('Not signed in yet');
}

/** The exact address, or the full command line with the variables it is given. */
export function platformTargetLines(server: McpServerConfig): string[] {
  const target = platformTarget(server);
  if (server.transport === 'http') return [vscode.l10n.t('Address: {0}', target)];
  const variables = Object.entries(server.env).map(([name, value]) => `${name}=${value}`);
  return [
    vscode.l10n.t('Command: {0}', target),
    ...(variables.length === 0 ? [] : [vscode.l10n.t('Variables: {0}', variables.join(', '))]),
  ];
}

/** The address to register with the vendor, when the user brings their own OAuth app. */
function redirectLines(server: McpServerConfig): string[] {
  const port = server.transport === 'http' ? server.oauth?.callbackPort : undefined;
  return port === undefined
    ? []
    : [vscode.l10n.t('Redirect address: {0}', mcpRedirectAddress(port))];
}

/** Everything the user agrees to, in one place, before anything is written. */
export function platformConfirmation(entry: PlatformEntry, server: McpServerConfig): string {
  return [
    ...platformTargetLines(server),
    vscode.l10n.t('Publisher: {0}', platformPublisherLabel(entry.publisher)),
    vscode.l10n.t('Sign-in: {0}', signInLabel(entry.signIn)),
    vscode.l10n.t('Documentation: {0}', entry.docsUrl),
    ...redirectLines(server),
    '',
    server.transport === 'stdio'
      ? vscode.l10n.t(
          'This program runs on this computer with your permissions. ClawAI still asks before every use.',
        )
      : vscode.l10n.t(
          'What the agent sends to this server leaves this computer. ClawAI still asks before every use.',
        ),
    vscode.l10n.t(
      'Product names belong to their owners. ClawAI is not affiliated with or endorsed by them.',
    ),
  ].join('\n');
}
