import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
}));

import { buildBrowserEvidenceReport } from '../../src/core/browser-evidence-report';
import { recordBrowserEvidenceComment } from '../../src/services/browser-evidence-comment';

import type { BrowserEvidenceReportInput } from '../../src/core/browser-evidence-report.types';

// Item 15, "Browser evidence walkthrough": "The user can comment on a
// screenshot or step and send it back" — this turns the comment into the
// report plus the follow-up message, without deciding how it is delivered.

function input(): BrowserEvidenceReportInput {
  return {
    reportId: 'report-1',
    sessionId: 'session-1',
    createdAt: '2026-12-05T08:00:00.000Z',
    operations: [
      {
        evidenceId: 'step-1',
        timestamp: '2026-12-05T08:00:00.000Z',
        operation: 'click',
        artifactPath: 'session-1/shot.png',
        artifactHash: 'sha256:a',
        consoleFailures: [],
        networkFailures: [],
      },
    ],
    consoleEntries: [],
    networkEntries: [],
  };
}

describe('recordBrowserEvidenceComment', () => {
  it('turns a comment on a step into a follow-up message naming its operation', () => {
    const report = buildBrowserEvidenceReport(input());

    const result = recordBrowserEvidenceComment(report, {
      commentId: 'comment-1',
      target: { kind: 'step', stepId: 'step-1' },
      text: 'This click looks wrong',
      createdAt: '2026-12-05T08:05:00.000Z',
    });

    expect(result.report.comments).toHaveLength(1);
    expect(result.followUp.text).toBe(
      'The user commented on the "click" step of the browser check: This click looks wrong',
    );
    expect(result.followUp.screenshotId).toBe('step-1');
  });

  it('turns a comment on a screenshot into a follow-up message with its id', () => {
    const report = buildBrowserEvidenceReport(input());

    const result = recordBrowserEvidenceComment(report, {
      commentId: 'comment-1',
      target: { kind: 'screenshot', screenshotId: 'step-1' },
      text: 'Button is missing',
      createdAt: '2026-12-05T08:05:00.000Z',
    });

    expect(result.followUp).toEqual({
      text: 'The user commented on a screenshot from the browser check: Button is missing',
      screenshotId: 'step-1',
    });
  });

  it('propagates a refusal for a comment targeting a step not in the report', () => {
    const report = buildBrowserEvidenceReport(input());

    expect(() =>
      recordBrowserEvidenceComment(report, {
        commentId: 'comment-1',
        target: { kind: 'step', stepId: 'missing' },
        text: 'Hello',
        createdAt: '2026-12-05T08:05:00.000Z',
      }),
    ).toThrow('not in this report');
  });
});
