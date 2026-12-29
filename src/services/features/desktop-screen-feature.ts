import * as vscode from 'vscode';
import { z } from 'zod';

import { desktopImageNameSchema } from '../../core/desktop-container';
import { DESKTOP_IMAGE } from '../../core/desktop-image.constants';
import { desktopBlock, desktopVisionModel } from '../../core/desktop-screen-gate';
import { DESKTOP_SCREEN_RELEASED } from '../../core/desktop-screen.constants';
import {
  clampToOrganizationFloor,
  organizationCeilingOf,
} from '../../core/organization-permission-floor';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { AttachmentUploadService } from '../attachment-upload-service';
import { desktopContainers } from '../desktop-containers';
import { desktopApprovals } from '../desktop-screen-dialogs';
import { attachDesktopScreen } from '../desktop-screen-registry';
import { DesktopScreenService } from '../desktop-screen-service';
import { userSetting } from '../feature-settings';
import { bypassInForce } from '../runtime-studio-helpers';

import type {
  DesktopBinding,
  DesktopBlockCode,
  DesktopSessionState,
  DesktopVisionModel,
} from '../../core/desktop-screen.types';
import type {
  DesktopApprovalPort,
  DesktopScreenDependencies,
  DesktopSessionEnd,
} from '../desktop-screen.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const STOP_COMMAND = 'clawAI.stopDesktopControl';
const LIVE_CONTEXT = 'clawAI.desktopControlLive';

const imageSetting = (): string =>
  userSetting('desktopUse.image', desktopImageNameSchema, DESKTOP_IMAGE.reference);
const terminalsSetting = (): boolean =>
  userSetting('desktopUse.allowTerminals', z.boolean(), false);

function blockOf(host: FeatureHost): DesktopBlockCode | undefined {
  const { agentMode, permissionMode } = host.configuration.read();
  const { organizationPolicy } = host.state.snapshot;
  const mode = clampToOrganizationFloor(permissionMode, organizationCeilingOf(organizationPolicy));
  return desktopBlock({
    released: DESKTOP_SCREEN_RELEASED,
    settingOn: userSetting('desktopUse.enabled', z.boolean(), true),
    workspaceTrusted: vscode.workspace.isTrusted,
    organizationPolicy,
    planMode: mode === 'PLAN' || agentMode === 'PLAN',
    image: imageSetting(),
  });
}

const accountOf = (host: FeatureHost): string =>
  host.state.snapshot.user?.id ?? 'account:anonymous';
const workspaceOf = (host: FeatureHost): string =>
  host.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing';

function bindingOf(host: FeatureHost, runId: string): DesktopBinding {
  return {
    runId,
    accountId: accountOf(host),
    backendUrl: host.configuration.read().backendUrl,
    workspaceId: workspaceOf(host),
    image: imageSetting(),
    allowTerminals: terminalsSetting(),
    epochs: JSON.stringify(host.studio.epochs),
  };
}

function visionOf(host: FeatureHost): DesktopVisionModel | undefined {
  const { models, routingMode, selectedModel } = host.state.snapshot;
  return desktopVisionModel(
    models.find((model) => model.key === selectedModel),
    routingMode === 'MANUAL_MODEL',
    zeroRetentionPosture.active(),
  );
}

async function uploadPicture(
  host: FeatureHost,
  png: Uint8Array,
  name: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  const attachment = {
    clientId: name,
    content: Buffer.from(png).toString('base64'),
    filename: `${name}.png`,
    mimeType: 'image/png',
    sizeBytes: png.byteLength,
  };
  try {
    const uploads = new AttachmentUploadService(host.backend);
    const [fileId] = await uploads.upload([attachment], signal, () => undefined);
    return fileId;
  } catch {
    signal.throwIfAborted();
    host.logger.warn('A desktop screenshot could not be uploaded.');
    return undefined;
  }
}

function announceEnd(host: FeatureHost, { reason, usage }: DesktopSessionEnd): void {
  host.logger.info('Desktop control ended', { reason, ...usage });
  const text = vscode.l10n.t(
    'Desktop control ended: {0} screenshots, {1} actions, {2} seconds.',
    String(usage.screenshots),
    String(usage.inputActions),
    String(Math.round(usage.activeMs / 1_000)),
  );
  void host.chatView.postNotice(text);
}

function liveIndicator(): vscode.StatusBarItem {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1_000);
  item.text = `$(record) ${vscode.l10n.t('Desktop control ON')}`;
  item.tooltip = vscode.l10n.t('Stop desktop control');
  item.command = STOP_COMMAND;
  item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
  return item;
}

/** Each action is asked, except in Bypass. Starting a session and sending screenshots still ask. */
function approvalsOf(host: FeatureHost): DesktopApprovalPort {
  const asked = desktopApprovals();
  return {
    ...asked,
    action: (request, signal) =>
      bypassInForce(host.configuration, host.state)
        ? Promise.resolve(true)
        : asked.action(request, signal),
  };
}

function dependenciesOf(
  host: FeatureHost,
  onState: (state: DesktopSessionState) => void,
): DesktopScreenDependencies {
  return {
    block: () => blockOf(host),
    binding: (runId) => bindingOf(host, runId),
    containers: desktopContainers({
      files: host.studio.files,
      accountId: () => accountOf(host),
      workspaceId: () => workspaceOf(host),
      cwd: host.context.extensionUri.fsPath,
    }),
    approvals: approvalsOf(host),
    vision: () => visionOf(host),
    upload: (png, name, signal) => uploadPicture(host, png, name, signal),
    record: (receipt) => {
      host.logger.info('desktop.screen receipt', receipt);
    },
    now: Date.now,
    onState,
    onEnded: (end) => {
      announceEnd(host, end);
    },
    warn: (message) => {
      host.logger.warn(message);
    },
  };
}

/** Ends the session with its run, and when an account, workspace, policy or setting changed. */
function watch(host: FeatureHost, service: DesktopScreenService): vscode.Disposable[] {
  const review = (): void => {
    const { runId } = service;
    if (runId === undefined) return;
    const run = host.state.snapshot.runtime.runs[runId];
    if (run !== undefined && run.status !== 'running') void service.stop('run-ended');
    else service.refresh();
  };
  return [
    new vscode.Disposable(host.state.subscribe(review)),
    vscode.workspace.onDidChangeConfiguration(review),
  ];
}

/**
 * `desktop.screen` (F030, ADR 0010). Released and on by default. A run is offered the tool
 * only while every gate is open: the user setting, workspace trust, the organization policy,
 * plan mode and a desktop image. Every call asks them again. The stop command always works.
 */
export const registerDesktopScreen: RegisterFeature = (host) => {
  const indicator = liveIndicator();
  const service = new DesktopScreenService(
    dependenciesOf(host, (state) => {
      // `ending` shows as stopped: nothing can act any more, however long the engine takes to
      // remove the container.
      const shown = state === 'starting' || state === 'live' || state === 'paused';
      if (shown) indicator.show();
      else indicator.hide();
      void vscode.commands.executeCommand('setContext', LIVE_CONTEXT, shown);
    }),
  );
  const detach = attachDesktopScreen(service);
  return [
    indicator,
    vscode.commands.registerCommand(STOP_COMMAND, async () => {
      if (service.runId === undefined) return;
      await Promise.all([service.stop('user'), host.coordinator.cancel()]);
    }),
    ...watch(host, service),
    new vscode.Disposable(() => {
      detach();
      void service.stop('shutdown');
    }),
  ];
};
