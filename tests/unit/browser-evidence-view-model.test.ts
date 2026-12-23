import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
}));

import {
  addBrowserEvidenceComment,
  buildBrowserEvidenceReport,
} from '../../src/core/browser-evidence-report';
import { toBrowserEvidenceViewModel } from '../../src/services/browser-evidence-view-model';

import type { BrowserEvidenceReportInput } from '../../src/core/browser-evidence-report.types';

// Item 15, "Browser evidence walkthrough": the view model is plain text only
// — every field is a string or number a webview renders with `textContent`,
// never `innerHTML`.

function input(): BrowserEvidenceReportInput {
  return {
    reportId: 'report-1',
    sessionId: 'session-1',
    createdAt: '2026-12-05T08:00:00.000Z',
    operations: [
      {
        evidenceId: 'step-1',
        timestamp: '2026-12-05T08:00:00.000Z',
        operation: 'navigate',
        artifactPath: 'session-1/shot.png',
        artifactHash: 'sha256:a',
        consoleFailures: [],
        networkFailures: [],
      },
    ],
    consoleEntries: [{ timestamp: '2026-12-05T08:00:01.000Z', level: 'error', message: 'boom' }],
    networkEntries: [
      {
        timestamp: '2026-12-05T08:00:02.000Z',
        method: 'GET',
        url: 'https://example.com',
        status: 500,
      },
    ],
  };
}

describe('toBrowserEvidenceViewModel', () => {
  it('renders steps, screenshots, console and network lines as plain strings', () => {
    const report = buildBrowserEvidenceReport(input());

    const viewModel = toBrowserEvidenceViewModel(report);

    expect(viewModel.reportId).toBe('report-1');
    expect(viewModel.summaryLabel).toBe('1 steps, 1 console errors, 1 network errors');
    expect(viewModel.steps).toEqual([
      {
        stepId: 'step-1',
        label: 'navigate — 2026-12-05T08:00:00.000Z',
        screenshotId: 'step-1',
        consoleFailureCount: 0,
        networkFailureCount: 0,
      },
    ]);
    expect(viewModel.screenshots).toEqual([
      { screenshotId: 'step-1', stepId: 'step-1', relativePath: 'session-1/shot.png' },
    ]);
    expect(viewModel.consoleLines).toEqual([{ label: '[error] boom' }]);
    expect(viewModel.networkLines).toEqual([{ label: 'GET https://example.com 500' }]);
    expect(typeof viewModel.steps[0]?.label).toBe('string');
  });

  it('renders a comment with its target resolved to a label', () => {
    const base = buildBrowserEvidenceReport(input());
    const report = addBrowserEvidenceComment(base, {
      commentId: 'comment-1',
      target: { kind: 'step', stepId: 'step-1' },
      text: 'Looks broken',
      createdAt: '2026-12-05T08:05:00.000Z',
    });

    const viewModel = toBrowserEvidenceViewModel(report);

    expect(viewModel.comments).toEqual([
      { commentId: 'comment-1', targetLabel: 'Step: navigate', text: 'Looks broken' },
    ]);
  });

  it('omits the screenshot id on a step that has none', () => {
    const report = buildBrowserEvidenceReport({
      ...input(),
      operations: [
        {
          evidenceId: 'step-2',
          timestamp: '2026-12-05T08:00:00.000Z',
          operation: 'click',
          consoleFailures: [],
          networkFailures: [],
        },
      ],
    });

    const viewModel = toBrowserEvidenceViewModel(report);

    expect(viewModel.steps[0]).not.toHaveProperty('screenshotId');
  });
});
