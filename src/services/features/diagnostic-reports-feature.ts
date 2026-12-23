import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import * as vscode from 'vscode';
import { z } from 'zod';

import extensionPackage from '../../../package.json';
import { IncidentClient } from '../../backend/incident-client';
import { DIAGNOSTIC_CONSENT_VERSION } from '../../core/diagnostic-report-event.constants';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { DiagnosticReportQueueFile } from '../../infrastructure/diagnostic-report-queue-file';
import { InstallationKeyStore, installationScope } from '../../infrastructure/installation-key';
import {
  askDiagnosticConsent,
  deleteDiagnosticReports,
  previewDiagnosticReports,
  reportsNotAvailable,
  showSentDiagnosticReports,
  toggleDiagnosticReports,
  type DiagnosticReportCommandDependencies,
} from '../diagnostic-report-commands';
import { DiagnosticReportService } from '../diagnostic-report-service';
import {
  DIAGNOSTIC_CONSENT_KEY,
  DIAGNOSTIC_QUEUE_DIRECTORY,
  DIAGNOSTIC_REPORTS_SETTING,
} from '../diagnostic-report-service.constants';
import { userSetting } from '../feature-settings';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';

function settingOn(): boolean {
  return userSetting(DIAGNOSTIC_REPORTS_SETTING, z.boolean(), false);
}

/** The setting alone is not consent: the answer to the current consent screen is needed too. */
function consentGiven(host: FeatureHost): boolean {
  return (
    settingOn() &&
    host.context.globalState.get(DIAGNOSTIC_CONSENT_KEY) === DIAGNOSTIC_CONSENT_VERSION
  );
}

function sendingAllowed(): boolean {
  return (
    !zeroRetentionPosture.active() && vscode.env.isTelemetryEnabled && vscode.workspace.isTrusted
  );
}

function accountScope(host: FeatureHost): string | undefined {
  const { backendUrl, user } = host.state.snapshot;
  return user === undefined ? undefined : installationScope(backendUrl, user.id);
}

async function recordConsent(host: FeatureHost, agreed: boolean): Promise<void> {
  // Consent first: other windows look for it as soon as the setting changes.
  await host.context.globalState.update(
    DIAGNOSTIC_CONSENT_KEY,
    agreed ? DIAGNOSTIC_CONSENT_VERSION : undefined,
  );
  if (settingOn() === agreed) return;
  await vscode.workspace
    .getConfiguration('clawAI')
    .update(DIAGNOSTIC_REPORTS_SETTING, agreed, vscode.ConfigurationTarget.Global);
}

/**
 * Failure reports, off until the user turns them on and agrees to the list of
 * what is sent. Watches from the outside: no run waits for anything here.
 */
export const registerDiagnosticReports: RegisterFeature = (host) => {
  const incidents = new IncidentClient(host.backend);
  const service = new DiagnosticReportService({
    state: host.state,
    definitions: () => host.studio.router.definitions(),
    queue: new DiagnosticReportQueueFile(
      join(host.context.globalStorageUri.fsPath, DIAGNOSTIC_QUEUE_DIRECTORY),
    ),
    keys: new InstallationKeyStore(host.context.secrets),
    incidents,
    consented: () => consentGiven(host),
    allowed: sendingAllowed,
    scope: () => accountScope(host),
    logger: host.logger,
    extensionVersion: extensionPackage.version,
    platform: process.platform,
    now: Date.now,
    eventId: randomUUID,
  });
  const commands: DiagnosticReportCommandDependencies = {
    service,
    incidents,
    consented: () => consentGiven(host),
    allowed: sendingAllowed,
    available: () => incidents.available(new AbortController().signal),
    setConsent: async (agreed) => {
      await recordConsent(host, agreed);
      service.refresh();
    },
  };
  const settle = (work: Promise<void>): void => {
    work.catch((error: unknown) => {
      host.logger.warn('Failure report settings could not be applied', error);
    });
  };
  const settingChanged = async (): Promise<void> => {
    service.refresh();
    if (!settingOn()) await service.withdraw();
    // Only the window the user is in asks; the others follow the setting.
    else if (!consentGiven(host) && vscode.window.state.focused) {
      if (await commands.available()) await askDiagnosticConsent(commands);
      else await reportsNotAvailable(commands);
    }
  };
  const retentionChanged = async (): Promise<void> => {
    service.refresh();
    if (zeroRetentionPosture.active()) await service.clearWaiting();
  };

  service.refresh();
  if (zeroRetentionPosture.active()) settle(service.clearWaiting());
  const stopWatchingRetention = zeroRetentionPosture.subscribe(() => {
    settle(retentionChanged());
  });
  return [
    { dispose: stopWatchingRetention },
    service,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`clawAI.${DIAGNOSTIC_REPORTS_SETTING}`)) {
        settle(settingChanged());
      }
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      service.refresh();
    }),
    vscode.env.onDidChangeTelemetryEnabled(() => {
      service.refresh();
    }),
    vscode.commands.registerCommand('clawAI.diagnosticReportsToggle', () =>
      toggleDiagnosticReports(commands),
    ),
    vscode.commands.registerCommand('clawAI.diagnosticReportsPreview', () =>
      previewDiagnosticReports(commands),
    ),
    vscode.commands.registerCommand('clawAI.diagnosticReportsSent', () =>
      showSentDiagnosticReports(commands),
    ),
    vscode.commands.registerCommand('clawAI.diagnosticReportsDelete', () =>
      deleteDiagnosticReports(commands),
    ),
  ];
};
