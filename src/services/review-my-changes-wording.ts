import * as vscode from 'vscode';

import { redactText } from '../core/redaction';

import { plainNotice } from './merge-conflict-messages';

import type { ReviewDimension } from '../core/code-review.types';
import type { ModelCostBand } from '../core/model-catalog';
import type { ReviewModelChoice } from './register-review-my-changes.types';
import type {
  PreparedReview,
  ReviewCostPreview,
  ReviewMyChangesResult,
} from './review-my-changes-service.types';

function costLabel(band: ModelCostBand): string {
  const labels: Record<ModelCostBand, string> = {
    FREE: vscode.l10n.t('Free'),
    CHEAP: vscode.l10n.t('Low cost'),
    STANDARD: vscode.l10n.t('Standard cost'),
    PREMIUM: vscode.l10n.t('Premium cost'),
    ULTRA: vscode.l10n.t('Highest cost'),
  };
  return labels[band];
}

function dimensionLabel(dimension: ReviewDimension): string {
  const labels: Record<ReviewDimension, string> = {
    correctness: vscode.l10n.t('Correctness'),
    security: vscode.l10n.t('Security'),
    tests: vscode.l10n.t('Tests'),
    performance: vscode.l10n.t('Performance'),
  };
  return labels[dimension];
}

function modelLine(choice: ReviewModelChoice): string {
  if (choice.model === undefined) {
    return vscode.l10n.t(
      'Model: {0}. The cost depends on the model the router picks.',
      choice.label,
    );
  }
  const cost =
    choice.costBand === undefined
      ? vscode.l10n.t('Cost class not reported')
      : costLabel(choice.costBand);
  return vscode.l10n.t('Model: {0} ({1}).', choice.label, cost);
}

/** What was left out, so a clean result is never read as covering it. */
function omissionLines(preview: ReviewCostPreview): string[] {
  return [
    ...(preview.withheldFiles === 0
      ? []
      : [
          vscode.l10n.t(
            '{0} file(s) are left out because their names look like secrets or cannot be read.',
            preview.withheldFiles,
          ),
        ]),
    ...(preview.truncated
      ? [vscode.l10n.t('The change is very large, so only part of it is reviewed.')]
      : []),
  ];
}

/** The size, the reviewers, the model and its cost class, shown before anything is spent. */
export function reviewCostDetail(prepared: PreparedReview, choice: ReviewModelChoice): string {
  const { preview } = prepared;
  return [
    vscode.l10n.t(
      '{0} reviewer(s) over {1} changed file(s), up to {2} tokens and {3} tool calls in total.',
      preview.dimensions.length,
      preview.changedFileCount,
      preview.estimatedMaxTokens,
      preview.estimatedMaxToolCalls,
    ),
    vscode.l10n.t('Reviewers: {0}', preview.dimensions.map(dimensionLabel).join(', ')),
    ...(prepared.guidanceNarrowed ? [vscode.l10n.t('REVIEW.md narrowed the focus.')] : []),
    modelLine(choice),
    ...omissionLines(preview),
  ].join('\n');
}

export function nothingToReview(preview: ReviewCostPreview): string {
  return [vscode.l10n.t('Nothing to review.'), ...omissionLines(preview)].join(' ');
}

/** Every reviewer failed, so nothing was looked at and "0 findings" would read as a clean result. */
function nothingRan({ findings, incomplete, preview }: ReviewMyChangesResult): boolean {
  return findings.length === 0 && incomplete.length === preview.dimensions.length;
}

export function reviewResult(result: ReviewMyChangesResult): string {
  const [first] = result.incomplete;
  if (first !== undefined && nothingRan(result)) {
    return vscode.l10n.t(
      'The review did not run: no reviewer could finish. Reason: {0}',
      plainNotice(redactText(first.reason)),
    );
  }
  const found = vscode.l10n.t(
    'Review found {0} finding(s) in the Problems panel.',
    result.findings.length,
  );
  if (result.incomplete.length === 0) return found;
  const unfinished = vscode.l10n.t(
    '{0} of {1} reviewers did not finish, so this review is incomplete.',
    result.incomplete.length,
    result.preview.dimensions.length,
  );
  return `${found} ${unfinished}`;
}
