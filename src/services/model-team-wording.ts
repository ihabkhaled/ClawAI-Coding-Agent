import * as vscode from 'vscode';

import type { ModelCostBand } from '../core/model-catalog';
import type {
  HelperFinding,
  HelperReceipt,
  ModelTeamReport,
  ModelTeamStop,
  TeamDecision,
  TeamFinding,
} from '../core/model-team.types';
import type { ModelTeamPanelFinding, ModelTeamPanelState } from './model-team-wording.types';

export function modelTeamCostLabel(band: ModelCostBand | undefined): string {
  if (band === undefined) return vscode.l10n.t('Cost unknown');
  const labels: Record<ModelCostBand, string> = {
    FREE: vscode.l10n.t('Free'),
    CHEAP: vscode.l10n.t('Low cost'),
    STANDARD: vscode.l10n.t('Standard cost'),
    PREMIUM: vscode.l10n.t('Premium cost'),
    ULTRA: vscode.l10n.t('Highest cost'),
  };
  return labels[band];
}

function decisionLabel(decision: TeamDecision): string {
  const labels: Record<TeamDecision, string> = {
    accepted: vscode.l10n.t('Accepted'),
    rejected: vscode.l10n.t('Rejected'),
    deferred: vscode.l10n.t('Deferred'),
  };
  return labels[decision];
}

function severityLabel(severity: HelperFinding['severity']): string {
  const labels: Record<HelperFinding['severity'], string> = {
    critical: vscode.l10n.t('Critical'),
    high: vscode.l10n.t('High'),
    medium: vscode.l10n.t('Medium'),
    low: vscode.l10n.t('Low'),
    info: vscode.l10n.t('Info'),
  };
  return labels[severity];
}

function stopLabel(stop: ModelTeamStop): string {
  const labels: Record<ModelTeamStop, string> = {
    calls: vscode.l10n.t('The helper call limit was reached.'),
    tokens: vscode.l10n.t('The token limit was reached.'),
    time: vscode.l10n.t('The time limit was reached.'),
    user: vscode.l10n.t('The review was stopped.'),
  };
  return labels[stop];
}

function reasonText(finding: TeamFinding): string {
  if (finding.deferral === 'budget') return vscode.l10n.t('Not decided: the budget was used up.');
  if (finding.deferral === 'no-answer') {
    return vscode.l10n.t('Not decided: the primary model gave no usable answer.');
  }
  return finding.reason;
}

function helperLine(helper: HelperReceipt): string {
  const line = vscode.l10n.t(
    '{0} ({1}): {2} calls, about {3} tokens',
    helper.displayName,
    modelTeamCostLabel(helper.costClass),
    String(helper.calls),
    String(helper.tokens),
  );
  return helper.failure === undefined ? line : `${line}. ${helper.failure}`;
}

function place(finding: TeamFinding): string {
  return finding.line === undefined ? finding.path : `${finding.path}:${String(finding.line)}`;
}

function count(report: ModelTeamReport, decision: TeamDecision): string {
  return String(report.findings.filter((finding) => finding.decision === decision).length);
}

function summary(report: ModelTeamReport): string {
  if (report.findings.length > 0) {
    return vscode.l10n.t(
      'Review finished: {0} accepted, {1} rejected, {2} deferred.',
      count(report, 'accepted'),
      count(report, 'rejected'),
      count(report, 'deferred'),
    );
  }
  // Silence from a helper that never answered is not a clean review.
  const isClean = report.helpers.some((helper) => helper.calls > 0 && helper.failure === undefined);
  return isClean && report.stoppedBy !== 'user' && report.stoppedBy !== 'time'
    ? vscode.l10n.t('The helper models reported no problems. That does not prove there are none.')
    : vscode.l10n.t('The helper models gave no usable review.');
}

function limitNotes(report: ModelTeamReport): string[] {
  return [
    ...(report.stoppedBy === undefined ? [] : [stopLabel(report.stoppedBy)]),
    ...(report.omittedFiles === 0
      ? []
      : [vscode.l10n.t('Changed files that were not sent: {0}', String(report.omittedFiles))]),
    ...(report.truncated
      ? [vscode.l10n.t('The change was too long, so only the first part was sent.')]
      : []),
  ];
}

function panelFinding(finding: TeamFinding): ModelTeamPanelFinding {
  return {
    title: finding.title,
    place: place(finding),
    helper: finding.helper,
    severity: severityLabel(finding.severity),
    decision: finding.decision,
    decisionLabel: decisionLabel(finding.decision),
    reason: reasonText(finding),
  };
}

export const HIDDEN_MODEL_TEAM_PANEL: ModelTeamPanelState = {
  visible: false,
  running: false,
  status: '',
  notes: [],
  findings: [],
  canFix: false,
};

export function runningPanel(): ModelTeamPanelState {
  return {
    ...HIDDEN_MODEL_TEAM_PANEL,
    visible: true,
    running: true,
    status: vscode.l10n.t('The helper models are reviewing the change.'),
  };
}

export function reportPanel(report: ModelTeamReport): ModelTeamPanelState {
  return {
    visible: true,
    running: false,
    status: summary(report),
    notes: [...report.helpers.map(helperLine), ...limitNotes(report)],
    findings: report.findings.map(panelFinding),
    canFix: report.findings.some((finding) => finding.decision === 'accepted'),
  };
}

function findingLog(finding: TeamFinding): string {
  return [
    `### ${finding.id} ${decisionLabel(finding.decision)}: ${finding.title}`,
    '',
    `- ${place(finding)} (${severityLabel(finding.severity)}, ${finding.helper})`,
    `- ${vscode.l10n.t('Reason: {0}', reasonText(finding))}`,
    `- ${vscode.l10n.t('Evidence: {0}', finding.evidence)}`,
    `- ${vscode.l10n.t('Impact: {0}', finding.impact)}`,
    `- ${vscode.l10n.t('Suggested fix: {0}', finding.fix)}`,
    ...(finding.testIdea === undefined
      ? []
      : [`- ${vscode.l10n.t('Test idea: {0}', finding.testIdea)}`]),
  ].join('\n');
}

/** One entry of the decision log. Every model-written part is already a single line. */
export function reportLog(report: ModelTeamReport): string {
  return [
    `## ${report.finishedAt}`,
    [
      summary(report),
      '',
      ...(report.task.length === 0
        ? []
        : [`- ${vscode.l10n.t('Request: {0}', report.task.replaceAll(/\s+/gu, ' '))}`]),
      `- ${vscode.l10n.t('Primary model: {0}', report.primary)}`,
      ...report.helpers.map((helper) => `- ${helperLine(helper)}`),
      `- ${vscode.l10n.t(
        'Total: {0} of {1} helper calls, about {2} of {3} tokens',
        String(report.usage.calls),
        String(report.limits.calls),
        String(report.usage.tokens),
        String(report.limits.tokens),
      )}`,
      ...limitNotes(report).map((note) => `- ${note}`),
    ].join('\n'),
    ...report.findings.map(findingLog),
  ].join('\n\n');
}
