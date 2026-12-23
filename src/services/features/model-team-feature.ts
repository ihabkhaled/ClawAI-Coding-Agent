import * as vscode from 'vscode';
import { z } from 'zod';

import { excludeGlob } from '../../core/exclude-glob';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { readModelTeamChange } from '../model-team-change';
import { ModelTeamConsent } from '../model-team-consent';
import { ModelTeamController } from '../model-team-controller';
import { ModelTeamLog } from '../model-team-log';
import { watchAgentRuns } from '../model-team-run-watcher';
import { reviewWithModelTeam } from '../model-team-service';
import { readModelTeamSettings, saveModelTeam } from '../model-team-settings';
import { setUpModelTeam, toModelTeamHelper } from '../model-team-setup';
import { reportLog } from '../model-team-wording';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { ModelTeamSession } from '../model-team-controller.types';

const EXTRA_ID = 'model-team';
const panelMessageSchema = z
  .object({ action: z.enum(['state', 'stop', 'log', 'fix', 'dismiss']) })
  .strict();

function accountId(host: FeatureHost): string | undefined {
  const { connected, user } = host.state.snapshot;
  return connected ? user?.id : undefined;
}

/** The selected model, or nothing when the router picks one per request. */
function primaryKey(host: FeatureHost): string {
  const { routingMode, selectedModel } = host.state.snapshot;
  return routingMode === 'MANUAL_MODEL' ? selectedModel : '';
}

function session(host: FeatureHost, helperKeys: readonly string[]): ModelTeamSession | undefined {
  const account = accountId(host);
  if (account === undefined || !vscode.workspace.isTrusted) return undefined;
  const { models } = host.state.snapshot;
  const primary = primaryKey(host);
  return {
    accountId: account,
    primary:
      models.find((entry) => entry.key === primary)?.displayName ?? vscode.l10n.t('AUTO Router'),
    helpers: [...new Set(helperKeys)].flatMap((key) => {
      const entry = models.find((model) => model.key === key && model.key !== primary);
      return entry === undefined ? [] : [toModelTeamHelper(entry)];
    }),
  };
}

async function isRepositoryTop(folder: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder, '.git'));
    return true;
  } catch {
    return false;
  }
}

/** Ordinary files only: following a link could read outside the workspace. */
async function readText(
  folder: vscode.Uri,
  path: string,
  maxBytes: number,
): Promise<string | undefined> {
  try {
    const uri = vscode.Uri.joinPath(folder, ...path.split('/'));
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.type !== vscode.FileType.File || stat.size > maxBytes) return undefined;
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}

function exclusion(host: FeatureHost): (path: string) => boolean {
  const patterns = host.configuration.read().exclude.map(excludeGlob);
  return (path) => patterns.some((pattern) => pattern.test(path));
}

async function readChange(host: FeatureHost): Promise<string | undefined> {
  if (!vscode.workspace.isTrusted) return undefined;
  const rootKey = host.workspaceScope.snapshot().selectedFolderKey;
  if (rootKey === undefined) return undefined;
  const folder = host.workspaceScope.selectedFolder().uri;
  return readModelTeamChange({
    git: async (operation) => {
      const request = { rootKey, operation, ...(operation === 'diff' ? { ref: 'HEAD' } : {}) };
      return (await host.studio.git.execute(request)).output;
    },
    isRepositoryTop: () => isRepositoryTop(folder),
    readText: (path, maxBytes) => readText(folder, path, maxBytes),
    isExcluded: exclusion(host),
  });
}

async function openLog(host: FeatureHost, log: ModelTeamLog): Promise<void> {
  const account = accountId(host);
  const entries = account === undefined ? [] : log.entries(account);
  if (entries.length === 0) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('There is no model team decision yet.'),
    );
    return;
  }
  const document = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: [`# ${vscode.l10n.t('Model team decision log')}`, ...entries].join('\n\n'),
  });
  await vscode.window.showTextDocument(document, { preview: true });
}

function createController(
  host: FeatureHost,
  consent: ModelTeamConsent,
  log: ModelTeamLog,
): ModelTeamController {
  return new ModelTeamController({
    settings: readModelTeamSettings,
    session: (keys) => session(host, keys),
    change: () => readChange(host),
    isExcluded: (path) => exclusion(host)(path),
    review: (input) =>
      reviewWithModelTeam(
        {
          models: host.models,
          consent: (helper) => consent.ensure(helper),
          now: () => new Date(),
          unreadableAnswer: () => vscode.l10n.t('The answer could not be read.'),
          consentMissing: () =>
            vscode.l10n.t('Not asked: sending code to this provider is not allowed.'),
        },
        input,
      ),
    show: (panel) => void host.chatView.postExtra(EXTRA_ID, panel),
    tell: (message) => void vscode.window.showInformationMessage(message),
    record: (account, report) => log.add(account, reportLog(report)),
    warn: (message) => {
      host.logger.warn(message);
    },
  });
}

/** Stops and hides everything the moment the signed-in account is another one. */
function watchAccount(host: FeatureHost, controller: ModelTeamController): vscode.Disposable {
  let current = accountId(host);
  const stop = host.state.subscribe(() => {
    const next = accountId(host);
    if (next === current) return;
    const hadAccount = current !== undefined;
    current = next;
    if (hadAccount) controller.forget();
  });
  return new vscode.Disposable(stop);
}

async function setUp(host: FeatureHost, consent: ModelTeamConsent): Promise<void> {
  if (session(host, []) === undefined) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('The model team needs a signed-in account and a trusted workspace.'),
    );
    return;
  }
  await setUpModelTeam({
    catalog: host.state.snapshot.models,
    primaryKey: primaryKey(host),
    consent: (helper) => consent.ensure(helper),
  });
}

/**
 * One primary model plus up to two that review its finished work. Off by default.
 *
 * It reads and advises. Nothing here edits a file, runs a tool or starts a run:
 * accepted findings go to the message box, where the user decides.
 */
export const registerModelTeam: RegisterFeature = (host) => {
  const consent = new ModelTeamConsent(host.context.globalState, () => accountId(host));
  const log = new ModelTeamLog(host.context.workspaceState, () => !zeroRetentionPosture.active());
  const controller = createController(host, consent, log);

  const fix = async (): Promise<void> => {
    const text = controller.fixText();
    if (text !== undefined) await host.chatView.appendToComposer(text);
  };

  return [
    vscode.commands.registerCommand('clawAI.modelTeam.setUp', () => setUp(host, consent)),
    vscode.commands.registerCommand('clawAI.modelTeam.turnOff', async () => {
      controller.stop();
      await saveModelTeam([], false);
      await vscode.window.showInformationMessage(vscode.l10n.t('The model team is off.'));
    }),
    vscode.commands.registerCommand('clawAI.modelTeam.reviewNow', () => controller.reviewNow()),
    vscode.commands.registerCommand('clawAI.modelTeam.openLog', () => openLog(host, log)),
    vscode.commands.registerCommand('clawAI.modelTeam.withdrawConsent', async () => {
      controller.stop();
      await consent.withdrawAll();
      await vscode.window.showInformationMessage(
        vscode.l10n.t('Helper models will ask again before any code is sent.'),
      );
    }),
    host.chatView.extras.on(EXTRA_ID, async (payload, panel) => {
      const message = panelMessageSchema.safeParse(payload);
      if (!message.success) return;
      const actions = {
        state: () => panel.reply(controller.panel),
        stop: () => {
          controller.stop();
        },
        log: () => openLog(host, log),
        fix,
        dismiss: () => {
          controller.dismiss();
        },
      };
      await actions[message.data.action]();
    }),
    watchAgentRuns(host.state, {
      started: () => {
        controller.runStarted();
      },
      finished: (task) => {
        void controller.runFinished(task);
      },
    }),
    watchAccount(host, controller),
    new vscode.Disposable(() => {
      controller.stop();
    }),
  ];
};
