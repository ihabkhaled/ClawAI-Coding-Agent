import * as vscode from 'vscode';
import { z } from 'zod';

import { AutoReviewer } from '../core/auto-review';

import { DailyAllowance } from './daily-allowance';
import { userSetting } from './feature-settings';
import { modelTeamCostLabel } from './model-team-wording';
import { decisionDetail, decisionText } from './reviewed-auto-mode-wording';
import {
  MAX_SHOWN_DECISIONS,
  REVIEWED_AUTO_MODE_DAILY_DEFAULT,
  REVIEWED_AUTO_MODE_DAILY_LIMIT,
  REVIEWED_AUTO_MODE_USAGE_KEY,
  REVIEWED_AUTO_MODE_COMMANDS,
  REVIEWED_AUTO_MODE_CONFIRMED,
  REVIEWED_AUTO_MODE_ENABLED,
  REVIEWED_AUTO_MODE_MODEL,
  REVIEWED_AUTO_MODE_SECTION,
  REVIEWER_STATUS_PRIORITY,
  ROUTER_MODEL_KEY,
} from './reviewed-auto-mode.constants';

import type { AutoReviewRecord } from '../core/auto-review.types';
import type { ModelCatalogEntry } from '../core/model-catalog';
import type { FeatureHost } from './feature-host.types';

const dailyLimitSchema = z.number().int().min(1).max(5000);

type ReviewerHost = Pick<FeatureHost, 'chatView' | 'context' | 'logger' | 'models' | 'state'>;

/**
 * Reviewed auto mode as the user meets it: the switch, the first-time
 * confirmation, the counter and the list of who approved what.
 *
 * The reviewer works only while the user's own setting is on AND this account
 * has confirmed exactly this model. The setting alone starts nothing.
 */
export class ReviewedAutoModeService implements vscode.Disposable {
  readonly reviewer: AutoReviewer;
  private readonly status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    REVIEWER_STATUS_PRIORITY,
  );
  private readonly decisions: AutoReviewRecord[] = [];
  private readonly counts = { approved: 0, asked: 0, blocked: 0 };
  private pending = 0;
  private choosing = false;
  private limitNoticed = false;
  private readonly allowance: DailyAllowance;

  constructor(private readonly host: ReviewerHost) {
    this.status.name = vscode.l10n.t('ClawAI reviewer');
    this.allowance = new DailyAllowance(
      host.context.globalState,
      REVIEWED_AUTO_MODE_USAGE_KEY,
      () =>
        userSetting(
          REVIEWED_AUTO_MODE_DAILY_LIMIT,
          dailyLimitSchema,
          REVIEWED_AUTO_MODE_DAILY_DEFAULT,
        ),
    );
    this.reviewer = new AutoReviewer({
      modelKey: () => this.confirmedModel()?.key,
      mayAsk: () => this.mayAsk(),
      ask: (prompt, modelKey, signal) =>
        host.models.ask({ title: vscode.l10n.t('Safety review'), prompt, modelKey }, signal),
      onRecord: (record) => {
        this.record(record);
      },
      onPending: (pending) => {
        this.pending = pending;
        this.refresh();
      },
    });
    this.refresh();
  }

  dispose(): void {
    this.status.dispose();
  }

  /** One reviewer question from today's allowance; the person is told once when it runs out. */
  private mayAsk(): boolean {
    if (this.allowance.take()) return true;
    if (!this.limitNoticed) {
      this.limitNoticed = true;
      void vscode.window.showInformationMessage(
        vscode.l10n.t(
          'Today’s limit of reviewer questions is used up. Approvals come to you until tomorrow, or raise the limit in the settings.',
        ),
      );
    }
    return false;
  }

  /** The user edited the settings by hand: ask for the confirmation the command would have asked for. */
  async settingsChanged(event: vscode.ConfigurationChangeEvent): Promise<void> {
    if (!event.affectsConfiguration(REVIEWED_AUTO_MODE_SECTION)) return;
    this.refresh();
    if (this.enabled() && this.confirmedModel() === undefined) await this.turnOn();
  }

  /** Choose the reviewer, name it and what it costs, and only then switch the mode on. */
  async turnOn(): Promise<void> {
    if (this.choosing) return;
    this.choosing = true;
    try {
      const model = await this.chooseModel();
      if (model !== undefined && (await this.confirm(model))) await this.save(model);
    } finally {
      this.choosing = false;
      this.refresh();
    }
  }

  async turnOff(): Promise<void> {
    await this.host.context.globalState.update(REVIEWED_AUTO_MODE_CONFIRMED, undefined);
    await this.write(REVIEWED_AUTO_MODE_ENABLED, undefined);
    this.refresh();
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Reviewed auto mode is off. Every approval comes to you.'),
    );
  }

  async showDecisions(): Promise<void> {
    if (this.enabled() && this.confirmedModel() === undefined) {
      await this.turnOn();
      return;
    }
    const actions = this.enabled()
      ? [
          { label: vscode.l10n.t('Choose another reviewer'), run: () => this.turnOn() },
          { label: vscode.l10n.t('Turn off reviewed auto mode'), run: () => this.turnOff() },
        ]
      : [];
    const chosen = await vscode.window.showQuickPick<
      vscode.QuickPickItem & { run?: () => Promise<void> }
    >(
      [
        ...actions,
        ...this.decisions.map((record) => ({
          label: decisionText(record),
          description: new Date(record.at).toLocaleTimeString(vscode.env.language),
          detail: decisionDetail(record),
        })),
      ],
      {
        title: vscode.l10n.t('Who approved what'),
        placeHolder:
          this.decisions.length === 0
            ? vscode.l10n.t('No action has been reviewed yet.')
            : this.summary(),
      },
    );
    await chosen?.run?.();
  }

  refresh(): void {
    if (!this.enabled()) {
      this.status.hide();
      return;
    }
    const ready = this.confirmedModel() !== undefined;
    this.status.command = REVIEWED_AUTO_MODE_COMMANDS.show;
    this.status.text = this.statusText(ready);
    this.status.tooltip = ready
      ? this.summary()
      : vscode.l10n.t('Reviewed auto mode is not running. Choose a reviewer to start it.');
    this.status.show();
  }

  private statusText(ready: boolean): string {
    if (!ready) return `$(warning) ${vscode.l10n.t('Reviewer: setup needed')}`;
    if (this.pending > 0) return `$(sync~spin) ${vscode.l10n.t('Reviewing…')}`;
    return `$(law) ${vscode.l10n.t('Reviewed: {0}', String(this.reviewed()))}`;
  }

  private reviewed(): number {
    return this.counts.approved + this.counts.asked + this.counts.blocked;
  }

  private summary(): string {
    return vscode.l10n.t(
      'Reviewer: {0}. Reviewed: {1}. Approved: {2}. Blocked: {3}. Left to you: {4}.',
      this.confirmedModel()?.displayName ?? '-',
      String(this.reviewed()),
      String(this.counts.approved),
      String(this.counts.blocked),
      String(this.counts.asked),
    );
  }

  private enabled(): boolean {
    return (
      vscode.workspace.isTrusted && userSetting(REVIEWED_AUTO_MODE_ENABLED, z.boolean(), false)
    );
  }

  /** The reviewer, only when this account agreed to exactly this model and it is still offered. */
  private confirmedModel(): ModelCatalogEntry | undefined {
    if (!this.enabled()) return undefined;
    const key = userSetting(REVIEWED_AUTO_MODE_MODEL, z.string(), '');
    const agreed = this.host.context.globalState.get<unknown>(REVIEWED_AUTO_MODE_CONFIRMED);
    const expected = this.agreementFor(key);
    if (expected === undefined || agreed !== expected) return undefined;
    return this.offered().find((model) => model.key === key);
  }

  private agreementFor(modelKey: string): string | undefined {
    const { connected, user } = this.host.state.snapshot;
    return connected && user !== undefined ? `${user.id} ${modelKey}` : undefined;
  }

  private offered(): ModelCatalogEntry[] {
    return this.host.state.snapshot.models.filter(
      (model) => model.key !== ROUTER_MODEL_KEY && model.allowed !== false,
    );
  }

  private async chooseModel(): Promise<ModelCatalogEntry | undefined> {
    const models = this.offered();
    if (models.length === 0 || this.agreementFor('') === undefined) {
      await vscode.window.showWarningMessage(
        vscode.l10n.t('Sign in to ClawAI to choose a reviewer model.'),
      );
      return undefined;
    }
    const chosen = await vscode.window.showQuickPick(
      models.map((model) => ({
        label: model.displayName,
        description: `${modelTeamCostLabel(model.costClass)} · ${model.key}`,
        model,
      })),
      { title: vscode.l10n.t('Choose the model that reviews actions'), matchOnDescription: true },
    );
    return chosen?.model;
  }

  private async confirm(model: ModelCatalogEntry): Promise<boolean> {
    const accept = vscode.l10n.t('Turn on');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t('Let {0} answer ordinary approvals?', model.displayName),
      {
        modal: true,
        detail: vscode.l10n.t(
          '{0} will see ordinary actions the agent would ask you about, such as editing a file or running the tests, and can approve or block them. Every review is a question to that model and uses your own plan and credit. Deletes, pushes, protected files, anything that sends data out and anything it is unsure about still come to you. The reviewer can be wrong.',
          model.displayName,
        ),
      },
      accept,
    );
    return answer === accept;
  }

  private async save(model: ModelCatalogEntry): Promise<void> {
    const agreement = this.agreementFor(model.key);
    if (agreement === undefined) return;
    await this.host.context.globalState.update(REVIEWED_AUTO_MODE_CONFIRMED, agreement);
    await this.write(REVIEWED_AUTO_MODE_MODEL, model.key);
    await this.write(REVIEWED_AUTO_MODE_ENABLED, true);
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Reviewed auto mode is on. {0} is the reviewer.', model.displayName),
    );
  }

  private async write(key: string, value: boolean | string | undefined): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update(key, value, vscode.ConfigurationTarget.Global);
  }

  private record(record: AutoReviewRecord): void {
    this.decisions.unshift(record);
    this.decisions.length = Math.min(this.decisions.length, MAX_SHOWN_DECISIONS);
    this.host.logger.info('Reviewed auto mode decision', {
      action: record.tool,
      decidedBy: record.decidedBy,
      decision: record.decision,
      cause: record.cause,
    });
    if (record.decidedBy === 'reviewer') {
      if (record.decision !== 'denied') this.counts[record.decision] += 1;
      if (record.cause !== 'cancelled') this.announce(record);
    }
    this.refresh();
  }

  private announce(record: AutoReviewRecord): void {
    this.host.chatView.postNotice(decisionText(record)).catch((error: unknown) => {
      this.host.logger.warn('A reviewer decision could not be shown', String(error));
    });
  }
}
