import * as vscode from 'vscode';
import { z } from 'zod';

import { buildChangeReview } from '../../core/change-order-review';
import { turnSummary } from '../../core/turn-summary';
import { userSetting } from '../feature-settings';
import { plainNotice } from '../merge-conflict-messages';
import { ReviewAllChangesDocuments } from '../review-all-changes-documents';
import {
  refusalLabel,
  refusalMessage,
  reviewSummary,
  undoAllDetail,
} from '../review-all-changes-messages';
import { undoUnits } from '../review-all-changes-undo';
import { RunChangeRecorder } from '../run-change-recorder';

import type { ChangeReview, UndoUnit } from '../../core/change-order.types';
import type { TurnSummary } from '../../core/turn-summary.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const turnSummaryRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('summary'), requestId: z.string().max(200) }).strict(),
  z.object({ action: z.literal('review') }).strict(),
  z.object({ action: z.literal('undo'), run: z.string().max(200) }).strict(),
]);

const toolDetailRequest = z
  .object({ action: z.enum(['diff', 'revert']), change: z.string().min(1).max(200) })
  .strict();

/** A box names its record and its run; a command names the record only. */
function boxOf(box: string): { readonly run: string; readonly requestId: string | undefined } {
  const [run = '', ...rest] = box.split('|');
  return { run, requestId: rest.length === 0 ? undefined : rest.join('|') };
}

class ReviewAllChanges {
  constructor(
    private readonly host: FeatureHost,
    private readonly recorder: RunChangeRecorder,
    private readonly documents: ReviewAllChangesDocuments,
  ) {}

  /** Opens every change of the last run in one tab, key files first. */
  async open(): Promise<void> {
    const review = await this.review();
    if (review === undefined) return;
    if (review.rows.length > 0) {
      await vscode.commands.executeCommand(
        'vscode.changes',
        vscode.l10n.t('ClawAI changes, key files first'),
        this.documents.resources(review.rows),
      );
    }
    this.offer(reviewSummary(review), vscode.l10n.t('Undo changes…'), () => this.undo());
  }

  /**
   * Asks which changes to take back, then checks every file again before
   * writing. `box` is the record the person was looking at, and names the run
   * when it came from the box under one answer.
   */
  async undo(box = this.recorder.stamp): Promise<void> {
    const { run, requestId } = boxOf(box);
    if (this.isOutdated(run)) return;
    const review = await this.review(requestId);
    if (review === undefined || this.refuseWhileBusy()) return;
    const everything = { label: vscode.l10n.t('All files'), id: undefined };
    const picked = await vscode.window.showQuickPick(
      [
        ...(review.units.length > 1 ? [everything] : []),
        ...review.units.map(({ id, refusal }) => ({
          // Names the folder too when there is more than one.
          label: vscode.workspace.asRelativePath(vscode.Uri.parse(id)),
          id,
          ...(refusal === undefined ? {} : { description: refusalLabel(refusal) }),
        })),
      ],
      { title: vscode.l10n.t('Undo which changes?') },
    );
    if (picked === undefined) return;
    if (picked.id === undefined && !(await this.confirmAll(review.units))) return;
    // The question may have been open for minutes: look at the files again.
    if (!this.mayStillUndo(run)) return;
    const latest = await this.review(requestId);
    if (latest === undefined) return;
    await this.apply(
      picked.id === undefined ? latest.units : latest.units.filter(({ id }) => id === picked.id),
      picked.id !== undefined,
    );
  }

  /** One row's "Open diff": the files of that edit, against their content before the run. */
  async openEdit(change: string): Promise<void> {
    const review = await this.review();
    if (review === undefined) return;
    const ids = new Set(this.recorder.filesOf(change));
    const rows = review.rows.filter(({ id }) => ids.has(id));
    if (rows.length === 0) {
      this.nothingToShow();
      return;
    }
    await vscode.commands.executeCommand(
      'vscode.changes',
      vscode.l10n.t('ClawAI changes, key files first'),
      this.documents.resources(rows),
    );
  }

  /**
   * One row's "Revert". The record only knows each file as it was before the
   * run, so the question says that every change of the run to them goes back.
   */
  async revertEdit(change: string): Promise<void> {
    const units = await this.unitsOf(change);
    if (units === undefined) return;
    const undo = vscode.l10n.t('Undo');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t(
        'Undo every change ClawAI made in its last run to these files: {0}?',
        units.map(({ path }) => plainNotice(path)).join(', '),
      ),
      { modal: true, detail: undoAllDetail(units) },
      undo,
    );
    if (answer !== undo) return;
    // The question may have been open for minutes: look at the files again.
    const latest = await this.unitsOf(change);
    if (latest !== undefined) await this.apply(latest, latest.length === 1);
  }

  private async unitsOf(change: string): Promise<readonly UndoUnit[] | undefined> {
    const review = await this.review(this.recorder.ownerOfEdit(change));
    if (review === undefined || this.refuseWhileBusy()) return undefined;
    const ids = new Set(this.recorder.filesOf(change));
    const units = review.units.filter(({ id }) => ids.has(id));
    if (units.length > 0) return units;
    this.nothingToShow();
    return undefined;
  }

  private mayStillUndo(run: string): boolean {
    return !this.refuseWhileBusy() && !this.isOutdated(run);
  }

  private isOutdated(run: string): boolean {
    if (run === this.recorder.stamp) return false;
    void vscode.window.showInformationMessage(
      vscode.l10n.t('A newer run has changed files since. Use the newest box to undo.'),
    );
    return true;
  }

  private nothingToShow(): void {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('There are no ClawAI file changes to review.'),
    );
  }

  /** What the run that just ended changed, for the box under its answer. */
  async summary(requestId: string): Promise<(TurnSummary & { readonly run: string }) | undefined> {
    if (!vscode.workspace.isTrusted || !this.recorder.changedThisRun) return undefined;
    const run = `${this.recorder.stamp}|${requestId}`;
    const current = await this.recorder.currentFiles();
    const files = this.recorder.filesOfRun(requestId);
    return { ...turnSummary(buildChangeReview(files, current)), run };
  }

  /** Tells the user that a run has ended with changes, unless they switched that off. */
  announce(): void {
    if (!vscode.workspace.isTrusted) return;
    if (!userSetting('reviewAllChanges.notice', z.boolean(), true)) return;
    this.countChanges()
      .then((count) => {
        if (count === 0) return;
        this.offer(
          vscode.l10n.t('Files changed by ClawAI: {0}.', String(count)),
          vscode.l10n.t('Review changes'),
          () => this.open(),
        );
      })
      .catch((error: unknown) => {
        this.host.logger.error('The changes of the run could not be counted.', error);
      });
  }

  /** Runs a command and tells the user when it fails. */
  async guarded(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error: unknown) {
      this.host.logger.error('The change review failed.', error);
      void vscode.window.showErrorMessage(vscode.l10n.t('The change review could not be opened.'));
    }
  }

  private async countChanges(): Promise<number> {
    return buildChangeReview(this.recorder.files, await this.recorder.currentFiles()).units.length;
  }

  /** With a `requestId`, only that run's files; one another run also changed is left alone. */
  private async review(requestId?: string): Promise<ChangeReview | undefined> {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t(
          'This workspace is not trusted, so file changes are off. Chat and read-only review still work.',
        ),
      );
      return undefined;
    }
    const current = await this.recorder.currentFiles();
    const review =
      requestId === undefined
        ? buildChangeReview(this.recorder.files, current)
        : this.ownUnits(buildChangeReview(this.recorder.filesOfRun(requestId), current), requestId);
    if (review.units.length > 0) return review;
    this.nothingToShow();
    return undefined;
  }

  private ownUnits(review: ChangeReview, requestId: string): ChangeReview {
    return {
      ...review,
      units: review.units.map((unit) =>
        this.recorder.isSharedFile(unit.id, requestId)
          ? { ...unit, refusal: 'other-run', operations: [] }
          : unit,
      ),
    };
  }

  private refuseWhileBusy(): boolean {
    if (!this.recorder.isBusy) return false;
    void vscode.window.showWarningMessage(
      vscode.l10n.t('Wait until ClawAI has finished, then undo its changes.'),
    );
    return true;
  }

  private async confirmAll(units: readonly UndoUnit[]): Promise<boolean> {
    const undo = vscode.l10n.t('Undo');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t('Undo all changes ClawAI made in its last run?'),
      { modal: true, detail: undoAllDetail(units) },
      undo,
    );
    return answer === undo;
  }

  private async apply(units: readonly UndoUnit[], isSingle: boolean): Promise<void> {
    const [first] = units;
    if (isSingle && first?.refusal !== undefined) {
      void vscode.window.showWarningMessage(refusalMessage(first.path, first.refusal));
      return;
    }
    const { undone, errors } = await undoUnits(units, this.host.studio.transactions, this.recorder);
    for (const error of errors) this.host.logger.warn('A change could not be undone.', error);
    if (errors.length > 0) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t(
          'Files undone: {0}. The others could not be undone and stay as they are.',
          String(undone),
        ),
      );
      return;
    }
    void vscode.window.showInformationMessage(vscode.l10n.t('Files undone: {0}.', String(undone)));
  }

  /** A notice with one button. Not awaited: it may stay on the screen for hours. */
  private offer(message: string, button: string, action: () => Promise<void>): void {
    void vscode.window
      .showInformationMessage(message, button)
      .then((picked) => (picked === button ? this.guarded(action) : undefined));
  }
}

/**
 * Shows everything the last run changed in one multi-file diff, against the
 * content each file had just before the agent touched it, never against Git.
 */
export const registerReviewAllChanges: RegisterFeature = (host) => {
  const documents = new ReviewAllChangesDocuments();
  const recorder = new RunChangeRecorder({
    state: host.state,
    logger: host.logger,
    safeEdits: host.safeEdits,
    studio: host.studio,
    runEnded: () => {
      changes.announce();
    },
  });
  const changes = new ReviewAllChanges(host, recorder, documents);
  return [
    documents,
    recorder,
    host.chatView.extras.on('turn-summary', async (payload, panel) => {
      const request = turnSummaryRequest.safeParse(payload);
      if (!request.success) return;
      const { data } = request;
      if (data.action === 'review') await changes.guarded(() => changes.open());
      else if (data.action === 'undo') await changes.guarded(() => changes.undo(data.run));
      else {
        const summary = await changes.summary(data.requestId);
        if (summary !== undefined) await panel.reply({ requestId: data.requestId, ...summary });
      }
    }),
    host.chatView.extras.on('tool-detail', async (payload) => {
      const request = toolDetailRequest.safeParse(payload);
      if (!request.success) return;
      const { action, change } = request.data;
      await changes.guarded(() =>
        action === 'diff' ? changes.openEdit(change) : changes.revertEdit(change),
      );
    }),
    vscode.commands.registerCommand('clawAI.reviewAllChanges', () =>
      changes.guarded(() => changes.open()),
    ),
    vscode.commands.registerCommand('clawAI.undoReviewedChanges', () =>
      changes.guarded(() => changes.undo()),
    ),
  ];
};
