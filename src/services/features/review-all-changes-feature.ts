import * as vscode from 'vscode';
import { z } from 'zod';

import { buildChangeReview } from '../../core/change-order-review';
import { userSetting } from '../feature-settings';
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
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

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

  /** Asks which changes to take back, then checks every file again before writing. */
  async undo(): Promise<void> {
    const review = await this.review();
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
    if (this.refuseWhileBusy()) return;
    const latest = await this.review();
    if (latest === undefined) return;
    await this.apply(
      picked.id === undefined ? latest.units : latest.units.filter(({ id }) => id === picked.id),
      picked.id !== undefined,
    );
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

  private async review(): Promise<ChangeReview | undefined> {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t(
          'This workspace is not trusted, so file changes are off. Chat and read-only review still work.',
        ),
      );
      return undefined;
    }
    const review = buildChangeReview(this.recorder.files, await this.recorder.currentFiles());
    if (review.units.length > 0) return review;
    void vscode.window.showInformationMessage(
      vscode.l10n.t('There are no ClawAI file changes to review.'),
    );
    return undefined;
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
    vscode.commands.registerCommand('clawAI.reviewAllChanges', () =>
      changes.guarded(() => changes.open()),
    ),
    vscode.commands.registerCommand('clawAI.undoReviewedChanges', () =>
      changes.guarded(() => changes.undo()),
    ),
  ];
};
