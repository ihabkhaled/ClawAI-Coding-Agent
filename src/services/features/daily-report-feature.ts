import { randomBytes } from 'node:crypto';

import * as vscode from 'vscode';

import {
  buildDailyReport,
  dailySummaryPrompt,
  hasReportedWork,
  reportDay,
} from '../../core/daily-report';
import { dailyReportHtml } from '../../core/daily-report-html';
import { MAX_REPORT_SUMMARY_CHARS } from '../../core/daily-report.constants';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { gitOwnCommits } from '../../infrastructure/git-own-commits';
import { pickReportDay } from '../daily-report-day-picker';
import { dailyReportLabels } from '../daily-report-labels';

import type { DailyReport, DailyReportSummary, ReportDay } from '../../core/daily-report.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const SHOW_COMMAND = 'clawAI.showDailyReport';
const SUMMARY_COMMAND = 'clawAI.summarizeDailyReport';
const PANEL_TYPE = 'clawAI.dailyReport';

interface OpenReport {
  readonly panel: vscode.WebviewPanel;
  readonly report: DailyReport;
  /** Whose work it is: a summary is never written for the next account. */
  readonly account: string;
  /** Aborted when the page is closed or replaced. */
  readonly closed: AbortController;
}

/**
 * One local page about one day of the user's own work in the selected folder.
 * Nothing leaves the machine until the user follows the summary link.
 */
class DailyReportFeature implements vscode.Disposable {
  private open: OpenReport | undefined;

  /** Pages whose summary is being written or already written. */
  private readonly busy = new WeakSet<OpenReport>();

  constructor(private readonly host: FeatureHost) {}

  async show(requested: unknown): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t('The daily report needs a trusted workspace.'),
      );
      return;
    }
    // Throws, in the user's language, when no folder is open.
    const folder = this.host.workspaceScope.selectedFolder();
    const day = requested === 'today' ? reportDay(new Date()) : await pickReportDay();
    if (day === undefined) return;
    const account = this.account();
    const report = await this.collect(day, folder.uri, account);
    // The account may have changed while git and the journals were read.
    if (account === this.account()) this.present(report, account);
  }

  /** One summary per page: the link is gone while one is being written. */
  async summarize(): Promise<void> {
    const { open } = this;
    if (open === undefined || this.busy.has(open) || !hasReportedWork(open.report)) return;
    if (open.account !== this.account()) {
      open.panel.dispose();
      return;
    }
    this.busy.add(open);
    this.render(open, { state: 'writing' });
    try {
      const text = await this.host.models.ask(
        {
          title: vscode.l10n.t('Summary of the day'),
          prompt: dailySummaryPrompt(open.report, vscode.env.language),
        },
        open.closed.signal,
      );
      this.render(open, { state: 'written', text: text.slice(0, MAX_REPORT_SUMMARY_CHARS) });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.render(open, {
        state: 'failed',
        message: vscode.l10n.t('The summary could not be written: {0}', reason),
      });
      this.busy.delete(open);
    }
  }

  dispose(): void {
    this.open?.panel.dispose();
  }

  private account(): string {
    return this.host.state.snapshot.user?.id ?? 'account:anonymous';
  }

  private async collect(day: ReportDay, folder: vscode.Uri, account: string): Promise<DailyReport> {
    const workspace = this.host.workspaceScope.snapshot().selectedFolderKey ?? 'workspace:missing';
    const [commits, journals] = await Promise.all([
      folder.scheme === 'file' ? gitOwnCommits(folder.fsPath, day) : undefined,
      this.host.studio.journals.list(),
    ]);
    const { history } = this.host.state.snapshot;
    return buildDailyReport({
      day,
      commits,
      journals,
      account,
      workspace,
      titleOf: (threadId) => {
        const title = history.find(({ id }) => id === threadId)?.title?.trim();
        return title === undefined || title.length === 0 ? undefined : title;
      },
    });
  }

  private present(report: DailyReport, account: string): void {
    this.open?.panel.dispose();
    const panel = vscode.window.createWebviewPanel(
      PANEL_TYPE,
      dailyReportLabels(report.day, vscode.env.language).title,
      vscode.ViewColumn.Active,
      { enableScripts: false, enableCommandUris: [SUMMARY_COMMAND], localResourceRoots: [] },
    );
    const opened: OpenReport = { panel, report, account, closed: new AbortController() };
    this.open = opened;
    panel.onDidDispose(() => {
      opened.closed.abort();
      if (this.open === opened) this.open = undefined;
    });
    this.render(opened, { state: 'offered' });
  }

  private render(target: OpenReport, summary: DailyReportSummary): void {
    if (this.open !== target) return;
    target.panel.webview.html = dailyReportHtml({
      report: target.report,
      labels: dailyReportLabels(target.report.day, vscode.env.language),
      summary,
      zeroRetention: zeroRetentionPosture.active(),
      language: vscode.env.language,
      nonce: randomBytes(16).toString('base64'),
      summaryCommand: SUMMARY_COMMAND,
    });
  }
}

export const registerDailyReport: RegisterFeature = (host) => {
  const feature = new DailyReportFeature(host);
  return [
    vscode.commands.registerCommand(SHOW_COMMAND, (requested?: unknown) => feature.show(requested)),
    vscode.commands.registerCommand(SUMMARY_COMMAND, () => feature.summarize()),
    feature,
  ];
};
