import * as vscode from 'vscode';
import { z } from 'zod';

import {
  decideAgentConsent,
  fetchAgentTools,
  invokeAgentTool,
} from '../backend/clawai-connections-client';
import { joinApiUrl } from '../core/configuration';

import { ClawAiConnections } from './clawai-connections';
import {
  CLAWAI_CONNECTIONS_SETTING,
  CLAWAI_OPEN_CONNECTIONS_COMMAND,
  CLAWAI_USE_CONNECTIONS_COMMAND,
} from './clawai-connections.constants';
import { userSetting } from './feature-settings';

import type { AgentInvokeBody } from '../backend/clawai-connections-client.types';
import type { UserQuestionAnswer, UserQuestionInput } from '../core/user-question';
import type { ClawAiConnectionLabels } from './clawai-connections.types';
import type { FeatureHost } from './feature-host.types';

const RISK_TEXT = {
  READ: () => vscode.l10n.t('only reads data'),
  WRITE: () => vscode.l10n.t('changes data'),
  DESTRUCTIVE: () => vscode.l10n.t('can delete data'),
} as const;

/** Every sentence the session can show; the same words reach the model and the approval card. */
export function clawAiConnectionLabels(): ClawAiConnectionLabels {
  return {
    notConnected: (platform) =>
      vscode.l10n.t(
        '{0} is not connected in your ClawAI account yet. Run "ClawAI: Open My Connections", connect it on the website, then ask again.',
        platform,
      ),
    unavailable: (platform) =>
      vscode.l10n.t('The ClawAI connection "{0}" is not available right now.', platform),
    noSuchTool: (tool) => vscode.l10n.t('This connection has no tool named "{0}".', tool),
    declined: (tool) => vscode.l10n.t('You declined to run "{0}", so nothing was done.', tool),
    consentUnavailable: (tool) =>
      vscode.l10n.t(
        'ClawAI could not ask for approval to run "{0}", so nothing was done. Approve it on the ClawAI website first.',
        tool,
      ),
    consentExpired: (tool) =>
      vscode.l10n.t(
        'The approval to run "{0}" expired or could not be sent, so nothing was done.',
        tool,
      ),
    failed: (platform, code) =>
      vscode.l10n.t('The ClawAI connection "{0}" could not finish the call ({1}).', platform, code),
    risk: (level) => RISK_TEXT[level](),
    question: {
      header: vscode.l10n.t('ClawAI connection'),
      text: (platform, tool, risk, preview) =>
        [
          vscode.l10n.t('Allow "{1}" on {0}? It {2}.', platform, tool, risk),
          '',
          vscode.l10n.t('Exactly what it would send:'),
          preview,
        ].join('\n'),
      allowOnce: vscode.l10n.t('Allow once'),
      allowChat: vscode.l10n.t('Allow in this chat'),
      always: vscode.l10n.t('Always allow'),
      deny: vscode.l10n.t('Deny'),
      allowOnceHelp: vscode.l10n.t('Run only this call.'),
      allowChatHelp: vscode.l10n.t('Run this tool without asking again in this chat.'),
      alwaysHelp: vscode.l10n.t(
        'Run this tool without asking again. You can take it back on the ClawAI website.',
      ),
      denyHelp: vscode.l10n.t('Do nothing.'),
    },
  };
}

/**
 * Builds the connections for an editor window. `ask` is the approval card's own question
 * (`ApprovalBroker.ask`); `conversationId` names the open chat so "allow in this chat" can be offered.
 */
export function createClawAiConnections(
  host: Pick<FeatureHost, 'backend' | 'configuration'>,
  ask: (input: UserQuestionInput, signal?: AbortSignal) => Promise<UserQuestionAnswer>,
  conversationId?: () => string | undefined,
): ClawAiConnections {
  const request = <T>(
    path: string,
    schema: z.ZodType<T>,
    options?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown },
  ): Promise<T> => host.backend().integrationRequest(path, schema, options);
  return new ClawAiConnections({
    enabled: () => userSetting(CLAWAI_CONNECTIONS_SETTING, z.boolean(), false),
    invokeUrl: () => {
      const { backendUrl } = host.configuration.read();
      return backendUrl === '' ? undefined : joinApiUrl(backendUrl, '/plugins/invoke');
    },
    fetchTools: () => fetchAgentTools(request),
    ports: {
      invoke: (body: AgentInvokeBody) => invokeAgentTool(request, body),
      decide: (id, choice, confirm) => decideAgentConsent(request, id, choice, confirm),
      ask,
      labels: clawAiConnectionLabels(),
      ...(conversationId === undefined ? {} : { conversationId }),
    },
  });
}

/** The two commands: open the web page where platforms are connected, and switch the feature on. */
export function registerClawAiConnectionCommands(
  connections: ClawAiConnections,
  host: Pick<FeatureHost, 'configuration'>,
): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand(CLAWAI_OPEN_CONNECTIONS_COMMAND, async () => {
      const { frontendUrl } = host.configuration.read();
      if (frontendUrl === undefined || frontendUrl === '') return;
      connections.refresh();
      await vscode.env.openExternal(
        vscode.Uri.parse(connections.connectionsPage(frontendUrl), true),
      );
    }),
    vscode.commands.registerCommand(CLAWAI_USE_CONNECTIONS_COMMAND, async () => {
      const use = vscode.l10n.t('Use my ClawAI connections');
      const choice = await vscode.window.showInformationMessage(
        vscode.l10n.t(
          'Let the agent use the platforms you connected in your ClawAI account? Every call still asks you first. No platform token is stored on this computer.',
        ),
        { modal: true },
        use,
      );
      if (choice !== use) return;
      await vscode.workspace
        .getConfiguration('clawAI')
        .update(CLAWAI_CONNECTIONS_SETTING, true, vscode.ConfigurationTarget.Global);
      connections.refresh();
    }),
  ];
}

/** Builds the connections for the studio and ties their two commands to the extension's lifetime. */
export function attachClawAiConnections(
  context: Pick<vscode.ExtensionContext, 'subscriptions'>,
  host: Pick<FeatureHost, 'backend' | 'configuration'>,
  approvals: {
    ask(input: UserQuestionInput, signal?: AbortSignal): Promise<UserQuestionAnswer>;
  },
): ClawAiConnections {
  const connections = createClawAiConnections(host, (input, signal) =>
    approvals.ask(input, signal),
  );
  context.subscriptions.push(...registerClawAiConnectionCommands(connections, host));
  return connections;
}
