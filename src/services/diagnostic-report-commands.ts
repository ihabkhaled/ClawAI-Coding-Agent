import * as vscode from 'vscode';

import { redactText } from '../core/redaction';

import type { DiagnosticReportService } from './diagnostic-report-service';
import type { IncidentPort } from './diagnostic-report-service.types';

export interface DiagnosticReportCommandDependencies {
  readonly service: DiagnosticReportService;
  readonly incidents: Pick<IncidentPort, 'deleteMine' | 'mine'>;
  readonly consented: () => boolean;
  readonly allowed: () => boolean;
  /** Whether the server has the incident service; reports are not offered until it says so. */
  readonly available: () => Promise<boolean>;
  /** Records the answer: the consent and the user setting together. */
  readonly setConsent: (agreed: boolean) => Promise<void>;
}

function errorText(error: unknown): string {
  return redactText(error instanceof Error ? error.message : String(error));
}

async function openJson(value: unknown): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    content: JSON.stringify(value, null, 2),
    language: 'json',
  });
  await vscode.window.showTextDocument(document, { preview: true });
}

function consentDetail(): string {
  return [
    vscode.l10n.t(
      'Sent: the kind of failure and its code, the built-in tool involved, the number of tries, the time, the extension version, your operating system family, a random installation number, and how many runs and tool calls succeeded.',
    ),
    vscode.l10n.t(
      'Never sent: your code, prompts, answers, file names or paths, file contents, error text, sign-in tokens or keys.',
    ),
    vscode.l10n.t(
      'New in this version: for a failed run, a report also holds the kind of error and the step it happened at, both from a fixed list, and up to 8 function names with line numbers from the ClawAI extension itself.',
    ),
    vscode.l10n.t(
      'Reports go to your ClawAI account, signed with a key made on this computer. You can preview, view and delete them at any time. Nothing is sent while zero data retention is on.',
    ),
  ].join('\n\n');
}

/**
 * The answer while the server has no incident service: nothing to agree to, and a
 * setting switched on by hand goes back off so no report waits for a receiver.
 */
export async function reportsNotAvailable(
  dependencies: DiagnosticReportCommandDependencies,
): Promise<void> {
  await dependencies.setConsent(false);
  await vscode.window.showInformationMessage(
    vscode.l10n.t(
      'Failure reports are not available on your ClawAI server yet, so nothing was turned on.',
    ),
  );
}

/** The consent screen. Closing it, or looking at the example, is not a yes. */
export async function askDiagnosticConsent(
  dependencies: DiagnosticReportCommandDependencies,
): Promise<void> {
  const turnOn = vscode.l10n.t('Turn on');
  const example = vscode.l10n.t('Show an example');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Send failure reports to ClawAI?'),
    { modal: true, detail: consentDetail() },
    turnOn,
    example,
  );
  if (choice === turnOn) {
    await dependencies.setConsent(true);
    await vscode.window.showInformationMessage(
      dependencies.allowed()
        ? vscode.l10n.t('Failure reports are on.')
        : vscode.l10n.t(
            'Failure reports are on, but nothing is sent while zero data retention is on, VS Code telemetry is off, or this folder is not trusted.',
          ),
    );
    return;
  }
  // Not a yes: a setting switched on by hand goes back off.
  await dependencies.setConsent(false);
  if (choice === example) await previewDiagnosticReports(dependencies);
}

/** `clawAI.diagnosticReportsToggle` */
export async function toggleDiagnosticReports(
  dependencies: DiagnosticReportCommandDependencies,
): Promise<void> {
  if (!dependencies.consented()) {
    if (await dependencies.available()) await askDiagnosticConsent(dependencies);
    else await reportsNotAvailable(dependencies);
    return;
  }
  const turnOff = vscode.l10n.t('Turn off');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Failure reports are on. Turn them off?'),
    { modal: true },
    turnOff,
  );
  if (choice !== turnOff) return;
  await dependencies.setConsent(false);
  await dependencies.service.withdraw();
  await vscode.window.showInformationMessage(
    vscode.l10n.t(
      'Failure reports are off, and the reports waiting on this computer were deleted.',
    ),
  );
}

/** `clawAI.diagnosticReportsPreview` */
export async function previewDiagnosticReports(
  dependencies: Pick<DiagnosticReportCommandDependencies, 'service'>,
): Promise<void> {
  const { batch, example } = await dependencies.service.preview();
  await openJson(batch);
  await vscode.window.showInformationMessage(
    example
      ? vscode.l10n.t('Nothing is waiting to be sent. This example shows what a report looks like.')
      : vscode.l10n.t('These reports are waiting. This is exactly what will be sent next.'),
  );
}

/** `clawAI.diagnosticReportsSent` */
export async function showSentDiagnosticReports(
  dependencies: Pick<DiagnosticReportCommandDependencies, 'incidents'>,
): Promise<void> {
  try {
    const sent = await dependencies.incidents.mine();
    if (sent.items.length === 0) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('ClawAI holds no failure reports from you.'),
      );
      return;
    }
    await openJson(sent);
  } catch (error: unknown) {
    await vscode.window.showErrorMessage(
      vscode.l10n.t('Your failure reports could not be loaded: {0}', errorText(error)),
    );
  }
}

/** `clawAI.diagnosticReportsDelete` */
export async function deleteDiagnosticReports(
  dependencies: Pick<DiagnosticReportCommandDependencies, 'incidents' | 'service'>,
): Promise<void> {
  const confirm = vscode.l10n.t('Delete');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Delete every failure report you sent, and those waiting on this computer?'),
    { modal: true },
    confirm,
  );
  if (choice !== confirm) return;
  try {
    await dependencies.service.clearWaiting();
    const deleted = await dependencies.incidents.deleteMine();
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Failure reports deleted from ClawAI: {0}', String(deleted)),
    );
  } catch (error: unknown) {
    // Never reported as deleted when the server did not say so.
    await vscode.window.showErrorMessage(
      vscode.l10n.t('Your failure reports could not be deleted: {0}', errorText(error)),
    );
  }
}
