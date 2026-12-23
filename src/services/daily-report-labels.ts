import * as vscode from 'vscode';

import type { DailyReportLabels, ReportDay } from '../core/daily-report.types';

/** The words of the page in the editor's language. */
export function dailyReportLabels(day: ReportDay, language: string): DailyReportLabels {
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'full' }).format(day.start);
  return {
    title: vscode.l10n.t('What you did on {0}', date),
    commits: vscode.l10n.t('Your commits'),
    noCommits: vscode.l10n.t('You made no commits on this day.'),
    commitsUnavailable: vscode.l10n.t(
      'Your commits could not be read. The folder may not be a git repository, may have no commits yet, or git may have no email address set.',
    ),
    conversations: vscode.l10n.t('Your conversations with the agent'),
    noConversations: vscode.l10n.t('The agent did no work in this folder on this day.'),
    outcome: (finished, stopped, unfinished) =>
      vscode.l10n.t(
        'Finished: {0}. Stopped: {1}. Not finished: {2}.',
        finished,
        stopped,
        unfinished,
      ),
    cut: (shown) => vscode.l10n.t('Only the first {0} are shown.', shown),
    retention: vscode.l10n.t(
      'Zero data retention is on, so only work from this editor session is known.',
    ),
    summary: vscode.l10n.t('Summary of the day'),
    writeSummary: vscode.l10n.t('Write a summary with AI'),
    summaryCost: vscode.l10n.t(
      'This sends the titles on this page to the model you chose and uses your ClawAI allowance.',
    ),
    writing: vscode.l10n.t('Writing the summary…'),
    rightsReserved: vscode.l10n.t('All rights reserved.'),
  };
}
