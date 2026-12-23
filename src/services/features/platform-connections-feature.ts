import * as vscode from 'vscode';

import { findPlatform } from '../../core/platforms/platform-catalog';
import { buildPlatformServer } from '../../core/platforms/platform-server';
import { redactText } from '../../core/redaction';
import { askForMcpToken } from '../mcp-credential-commands';
import { mcpCredentialService } from '../mcp-registration';
import {
  platformInputProblemText,
  platformRefusalText,
  platformTargetLines,
} from '../platform-connection-labels';
import {
  askPlatformInputs,
  askPlatformSignIn,
  confirmDisconnect,
  confirmPlatform,
  openPlatformDocumentation,
  pickConnection,
  pickConnectionAction,
  pickPlatform,
} from '../platform-connection-prompts';
import { PlatformConnectionService } from '../platform-connection-service';
import { forgetPlatformSignIn, hasPlatformSignIn } from '../platform-connection-sign-in';

import type { PlatformEntry } from '../../core/platforms/platform-catalog.types';
import type { PlatformServerResult } from '../../core/platforms/platform-server.types';
import type { RegisterFeature } from '../feature-host.types';
import type { McpCredentialService } from '../mcp-credential-service';
import type { PlatformConnection, PlatformRefusal } from '../platform-connection-service.types';

type BuiltServer = Extract<PlatformServerResult, { ok: true }>;

/** The three commands of "Connect a platform". They only ever change USER settings. */
class PlatformConnectionCommands {
  constructor(
    private readonly service: PlatformConnectionService,
    private readonly tokens: McpCredentialService,
  ) {}

  /** `id` names a catalogue platform and skips only the list; every question is still asked. */
  async connect(id?: unknown): Promise<void> {
    const named = typeof id === 'string' ? findPlatform(id) : undefined;
    const entry = named ?? (await this.pick());
    if (entry === undefined) return;
    if (await this.refused(entry, this.service.blocked(entry))) return;
    const built = await this.build(entry);
    if (built === undefined) return;
    // Checked before the question, so nobody agrees to what is then refused.
    if (await this.refused(entry, this.service.refusal(entry, built.server))) return;
    if (!(await confirmPlatform(entry, built.server))) return;
    await this.save(entry, built);
  }

  async list(): Promise<void> {
    const connection = await this.choose(vscode.l10n.t('Connected Platforms'));
    if (connection === undefined) return;
    const action = await pickConnectionAction(connection);
    if (action === 'documentation') await openPlatformDocumentation(connection.entry);
    if (action === 'disconnect') await this.remove(connection);
    if (action === 'token') await this.askToken(connection.server);
  }

  async disconnect(): Promise<void> {
    const connection = await this.choose(vscode.l10n.t('Disconnect a Platform'));
    if (connection !== undefined) await this.remove(connection);
  }

  private async pick(): Promise<PlatformEntry | undefined> {
    const { connections } = await this.service.list();
    return pickPlatform(new Set(connections.map((item) => item.entry.id)));
  }

  private async build(entry: PlatformEntry): Promise<BuiltServer | undefined> {
    const values = await askPlatformInputs(entry);
    if (values === undefined) return undefined;
    const options = await askPlatformSignIn(entry);
    if (options === undefined) return undefined;
    const built = buildPlatformServer(entry, values, options);
    if (built.ok) return built;
    await vscode.window.showErrorMessage(
      built.problem === 'invalid'
        ? vscode.l10n.t('ClawAI cannot sign in to {0} yet. Nothing was saved.', entry.name)
        : `${entry.name}: ${platformInputProblemText('pattern')}`,
    );
    return undefined;
  }

  /** The token comes first: backing out of it leaves the settings as they were. */
  private async save(entry: PlatformEntry, built: BuiltServer): Promise<void> {
    const { server, setting } = built;
    const takesToken = server.credential !== undefined;
    if (takesToken && !(await this.askToken(server))) return;
    let refusal: PlatformRefusal | undefined;
    try {
      refusal = await this.service.connect(entry, setting, server);
    } catch (error: unknown) {
      if (takesToken) await this.tokens.delete(server);
      throw error;
    }
    if (refusal !== undefined) {
      if (takesToken) await this.tokens.delete(server);
      await this.refused(entry, refusal);
      return;
    }
    await vscode.window.showInformationMessage(
      entry.signIn.kind === 'oauth'
        ? vscode.l10n.t(
            '{0} is added. Your browser opens to sign in the first time the agent uses it.',
            entry.name,
          )
        : vscode.l10n.t('{0} is added. Ask the agent to use it.', entry.name),
    );
  }

  private askToken(server: BuiltServer['server']): Promise<boolean> {
    return askForMcpToken(server, this.tokens, (shown) => platformTargetLines(shown).join('\n'));
  }

  private async remove(connection: PlatformConnection): Promise<void> {
    if (!(await confirmDisconnect(connection))) return;
    const { name } = connection.entry;
    if (await this.service.disconnect(connection.server)) {
      await vscode.window.showInformationMessage(vscode.l10n.t('{0} is disconnected.', name));
      return;
    }
    await vscode.window.showWarningMessage(
      vscode.l10n.t('The entry for {0} changed in the meantime. Nothing was removed.', name),
    );
  }

  private async choose(title: string): Promise<PlatformConnection | undefined> {
    const { connections, settingError } = await this.service.list();
    if (settingError !== undefined) {
      await this.showRefusal('', { code: 'setting-invalid', detail: settingError });
      return undefined;
    }
    if (connections.length > 0) return pickConnection(connections, title);
    const connect = vscode.l10n.t('Connect a Platform');
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t('No platform is connected yet.'),
      connect,
    );
    if (choice === connect) await this.connect();
    return undefined;
  }

  private async refused(
    entry: PlatformEntry,
    refusal: PlatformRefusal | undefined,
  ): Promise<boolean> {
    if (refusal === undefined) return false;
    await this.showRefusal(entry.name, refusal);
    return true;
  }

  private async showRefusal(name: string, refusal: PlatformRefusal): Promise<void> {
    const text = platformRefusalText(name, refusal);
    const fixable = refusal.code === 'setting-invalid' || refusal.code === 'name-taken';
    if (!fixable) {
      await vscode.window.showWarningMessage(text);
      return;
    }
    const open = vscode.l10n.t('Open Settings');
    if ((await vscode.window.showWarningMessage(text, open)) !== open) return;
    await vscode.commands.executeCommand('workbench.action.openSettings', 'clawAI.mcpServers');
  }
}

export const registerPlatformConnections: RegisterFeature = (host) => {
  const { secrets } = host.context;
  const tokens = mcpCredentialService(host.context, host.workspaceScope);
  const service = new PlatformConnectionService({
    readSetting: () => host.configuration.mcpServers(),
    writeSetting: async (value) => {
      await vscode.workspace
        .getConfiguration('clawAI')
        .update('mcpServers', value, vscode.ConfigurationTarget.Global);
    },
    organizationPolicy: () => host.state.snapshot.organizationPolicy?.mcpServers,
    workspaceTrusted: () => vscode.workspace.isTrusted,
    isSignedIn: (server) => hasPlatformSignIn(server, secrets, tokens),
    forgetSignIn: (server) => forgetPlatformSignIn(server, secrets, tokens),
  });
  const commands = new PlatformConnectionCommands(service, tokens);
  const register = (id: string, run: (argument?: unknown) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, async (argument?: unknown) => {
      try {
        await run(argument);
      } catch (error: unknown) {
        const message = redactText(error instanceof Error ? error.message : String(error));
        host.logger.error(`Platform connection failed: ${message}`);
        await vscode.window.showErrorMessage(
          vscode.l10n.t('The platform connection could not be changed: {0}', message),
        );
      }
    });
  return [
    register('clawAI.connectPlatform', (id) => commands.connect(id)),
    register('clawAI.listPlatforms', () => commands.list()),
    register('clawAI.disconnectPlatform', () => commands.disconnect()),
  ];
};
