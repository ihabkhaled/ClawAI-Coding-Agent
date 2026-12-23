import * as vscode from 'vscode';

import { parseReportDay, reportDay } from '../core/daily-report';

import type { ReportDay } from '../core/daily-report.types';

async function typedDay(): Promise<ReportDay | undefined> {
  const instruction = vscode.l10n.t('Type a day as YYYY-MM-DD, not later than today.');
  const text = await vscode.window.showInputBox({
    prompt: instruction,
    value: reportDay(new Date(), 2).key,
    validateInput: (value) =>
      parseReportDay(value, new Date()) === undefined ? instruction : undefined,
  });
  return text === undefined ? undefined : parseReportDay(text, new Date());
}

/** Today, yesterday or a typed day; undefined when the user closed the picker. */
export async function pickReportDay(): Promise<ReportDay | undefined> {
  const now = new Date();
  const today = reportDay(now);
  const yesterday = reportDay(now, 1);
  const chosen = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t('Today'), description: today.key, day: today },
      { label: vscode.l10n.t('Yesterday'), description: yesterday.key, day: yesterday },
      { label: vscode.l10n.t('Another day…'), description: '', day: undefined },
    ],
    { placeHolder: vscode.l10n.t('Which day do you want to see?') },
  );
  if (chosen === undefined) return undefined;
  return chosen.day ?? typedDay();
}
