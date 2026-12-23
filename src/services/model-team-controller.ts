import * as vscode from 'vscode';

import { acceptedFixPrompt, buildModelTeamBrief } from '../core/model-team-brief';

import { changeIdentity } from './model-team-change';
import { HIDDEN_MODEL_TEAM_PANEL, reportPanel, runningPanel } from './model-team-wording';

import type { ModelTeamReport } from '../core/model-team.types';
import type { ModelTeamControllerPorts, ModelTeamSession } from './model-team-controller.types';
import type { ModelTeamPanelState } from './model-team-wording.types';

/** Runs at most one review at a time and holds what the panel shows of it. */
export class ModelTeamController {
  private panelState: ModelTeamPanelState = HIDDEN_MODEL_TEAM_PANEL;
  private active: AbortController | undefined;
  private report: ModelTeamReport | undefined;
  /** What was already changed when the run began, so a run that changed nothing costs nothing. */
  private baseline: Promise<string | undefined> = Promise.resolve(undefined);

  constructor(private readonly ports: ModelTeamControllerPorts) {}

  get panel(): ModelTeamPanelState {
    return this.panelState;
  }

  runStarted(): void {
    this.baseline = this.isReady() ? this.currentIdentity() : Promise.resolve(undefined);
  }

  /** After a finished run. It never throws and never interrupts the user with an error. */
  async runFinished(task: string): Promise<void> {
    if (!this.isReady() || this.active !== undefined) return;
    try {
      await this.start(task, await this.baseline);
    } catch (error: unknown) {
      this.failed(error);
    }
  }

  /** The user's own request, so every reason not to review is said. */
  async reviewNow(): Promise<void> {
    const { enabled, helpers } = this.ports.settings();
    if (!enabled || helpers.length === 0) {
      this.ports.tell(vscode.l10n.t('Set up the model team first.'));
      return;
    }
    try {
      const refusal = await this.start('', undefined);
      if (refusal !== undefined) this.ports.tell(refusal);
    } catch (error: unknown) {
      this.failed(error);
      this.ports.tell(vscode.l10n.t('The model team could not review this change.'));
    }
  }

  stop(): void {
    this.active?.abort();
  }

  /** Another account must see nothing of this one's review, and pay for none of it. */
  forget(): void {
    this.stop();
    this.report = undefined;
    this.present(HIDDEN_MODEL_TEAM_PANEL);
  }

  dismiss(): void {
    if (this.active === undefined) this.present(HIDDEN_MODEL_TEAM_PANEL);
  }

  fixText(): string | undefined {
    const report = this.report;
    return report?.findings.some((finding) => finding.decision === 'accepted') === true
      ? acceptedFixPrompt(report.findings)
      : undefined;
  }

  private isReady(): boolean {
    const { enabled, helpers } = this.ports.settings();
    return enabled && helpers.length > 0;
  }

  private async currentIdentity(): Promise<string | undefined> {
    try {
      const change = await this.ports.change();
      return change === undefined ? undefined : changeIdentity(change);
    } catch {
      return undefined;
    }
  }

  /** Runs one review, or returns why there is none. */
  private async start(task: string, baseline: string | undefined): Promise<string | undefined> {
    // Checked here and not only by the callers: two runs can finish at the same moment.
    if (this.active !== undefined) {
      return vscode.l10n.t('A model team review is already running.');
    }
    const { helpers, limits } = this.ports.settings();
    const session = this.ports.session(helpers);
    if (session === undefined) {
      return vscode.l10n.t('The model team needs a signed-in account and a trusted workspace.');
    }
    if (session.helpers.length === 0) {
      return vscode.l10n.t('The chosen helper models are not available.');
    }
    const controller = new AbortController();
    this.active = controller;
    try {
      const change = await this.ports.change();
      if (change === undefined) {
        return vscode.l10n.t('The model team needs the top folder of a git repository.');
      }
      if (changeIdentity(change) === baseline) return undefined;
      const brief = buildModelTeamBrief({
        task,
        diff: change,
        isExcluded: (path) => this.ports.isExcluded(path),
      });
      if (brief.diff.length === 0) return vscode.l10n.t('There are no changes to review.');
      this.present(runningPanel());
      const report = await this.ports.review({
        brief,
        limits,
        helpers: session.helpers,
        primary: session.primary,
        signal: controller.signal,
      });
      await this.finish(session, report);
      return undefined;
    } finally {
      this.active = undefined;
      if (this.panelState.running) this.present(HIDDEN_MODEL_TEAM_PANEL);
    }
  }

  private async finish(session: ModelTeamSession, report: ModelTeamReport): Promise<void> {
    if (this.ports.session([])?.accountId !== session.accountId) return;
    this.report = report;
    this.present(reportPanel(report));
    await this.ports.record(session.accountId, report);
  }

  private failed(error: unknown): void {
    this.ports.warn(`Model team review failed: ${String(error)}`);
  }

  private present(panel: ModelTeamPanelState): void {
    this.panelState = panel;
    this.ports.show(panel);
  }
}
