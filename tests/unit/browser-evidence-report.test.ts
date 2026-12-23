import { describe, expect, it } from 'vitest';

import {
  addBrowserEvidenceComment,
  buildBrowserEvidenceReport,
  toBrowserEvidenceLogLevel,
} from '../../src/core/browser-evidence-report';
import {
  MAX_BROWSER_EVIDENCE_COMMENTS,
  MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS,
  MAX_BROWSER_EVIDENCE_STEPS,
} from '../../src/core/browser-evidence-report.constants';

import type {
  BrowserEvidenceReportInput,
  BrowserEvidenceStepInput,
} from '../../src/core/browser-evidence-report.types';

// Item 15, "Browser evidence walkthrough": one report per run, built from the
// run's browser operations plus the console and network activity a capture
// adapter collected, with every string redacted and every list bounded.

function operation(overrides: Partial<BrowserEvidenceStepInput> = {}): BrowserEvidenceStepInput {
  return {
    evidenceId: 'evidence-1',
    timestamp: '2026-12-05T08:00:00.000Z',
    operation: 'navigate',
    consoleFailures: [],
    networkFailures: [],
    ...overrides,
  };
}

function input(overrides: Partial<BrowserEvidenceReportInput> = {}): BrowserEvidenceReportInput {
  return {
    reportId: 'report-1',
    sessionId: 'session-1',
    createdAt: '2026-12-05T08:00:00.000Z',
    operations: [operation()],
    consoleEntries: [],
    networkEntries: [],
    ...overrides,
  };
}

describe('buildBrowserEvidenceReport', () => {
  it('turns one operation into a step, keeping a screenshot reference when one exists', () => {
    const report = buildBrowserEvidenceReport(
      input({
        operations: [operation({ artifactPath: 'session-1/shot.png', artifactHash: 'sha256:abc' })],
      }),
    );

    expect(report.steps).toEqual([
      {
        stepId: 'evidence-1',
        operation: 'navigate',
        timestamp: '2026-12-05T08:00:00.000Z',
        screenshotId: 'evidence-1',
        consoleFailureCount: 0,
        networkFailureCount: 0,
      },
    ]);
    expect(report.screenshots).toEqual([
      {
        screenshotId: 'evidence-1',
        stepId: 'evidence-1',
        relativePath: 'session-1/shot.png',
        hash: 'sha256:abc',
      },
    ]);
  });

  it('omits the screenshot reference when the operation produced none', () => {
    const report = buildBrowserEvidenceReport(input());

    expect(report.steps[0]).not.toHaveProperty('screenshotId');
    expect(report.screenshots).toEqual([]);
  });

  it('says why a step failed, redacted, bounded and without hidden characters', () => {
    const hidden = String.fromCharCode(0x202e);
    const report = buildBrowserEvidenceReport(
      input({
        operations: [
          operation({ failureText: `token=abcdefgh ${hidden}failed ${'x'.repeat(2_000)}` }),
        ],
      }),
    );

    const text = report.steps[0]?.failureText ?? '';
    expect(text).toContain('token=[REDACTED]');
    expect(text).not.toContain(hidden);
    expect(text).toHaveLength(500);
  });

  it('redacts and bounds console and network entries', () => {
    const report = buildBrowserEvidenceReport(
      input({
        consoleEntries: [
          {
            timestamp: '2026-12-05T08:00:00.000Z',
            level: 'error',
            message: 'token=sk-abcdefghijklmnop',
          },
        ],
        networkEntries: [
          {
            timestamp: '2026-12-05T08:00:00.000Z',
            method: 'GET',
            url: 'https://example.com/?api_key=secret-value',
            status: 500,
          },
        ],
      }),
    );

    expect(report.consoleEntries[0]?.message).toBe('token=[REDACTED]');
    expect(report.networkEntries[0]?.url).toBe('https://example.com/?api_key=[REDACTED]');
  });

  it('truncates an over-long console message to its cap', () => {
    const report = buildBrowserEvidenceReport(
      input({
        consoleEntries: [
          { timestamp: '2026-12-05T08:00:00.000Z', level: 'log', message: 'x'.repeat(10_000) },
        ],
      }),
    );

    expect(report.consoleEntries[0]?.message).toHaveLength(
      MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS,
    );
  });

  it('bounds the number of steps to the cap, keeping the earliest', () => {
    const operations = Array.from({ length: MAX_BROWSER_EVIDENCE_STEPS + 20 }, (_, index) =>
      operation({ evidenceId: `evidence-${String(index)}` }),
    );

    const report = buildBrowserEvidenceReport(input({ operations }));

    expect(report.steps).toHaveLength(MAX_BROWSER_EVIDENCE_STEPS);
    expect(report.steps[0]?.stepId).toBe('evidence-0');
  });

  it('starts with no comments', () => {
    expect(buildBrowserEvidenceReport(input()).comments).toEqual([]);
  });
});

describe('toBrowserEvidenceLogLevel', () => {
  it('maps Playwright console message types to the report levels', () => {
    expect(toBrowserEvidenceLogLevel('error')).toBe('error');
    expect(toBrowserEvidenceLogLevel('assert')).toBe('error');
    expect(toBrowserEvidenceLogLevel('warning')).toBe('warn');
    expect(toBrowserEvidenceLogLevel('info')).toBe('info');
    expect(toBrowserEvidenceLogLevel('dir')).toBe('log');
  });
});

describe('addBrowserEvidenceComment', () => {
  it('attaches a comment on an existing step, redacted', () => {
    const report = buildBrowserEvidenceReport(input());

    const updated = addBrowserEvidenceComment(report, {
      commentId: 'comment-1',
      target: { kind: 'step', stepId: 'evidence-1' },
      text: 'Why did this fail? token=sk-abcdefghijklmnop',
      createdAt: '2026-12-05T08:05:00.000Z',
    });

    expect(updated.comments).toEqual([
      {
        commentId: 'comment-1',
        target: { kind: 'step', stepId: 'evidence-1' },
        text: 'Why did this fail? token=[REDACTED]',
        createdAt: '2026-12-05T08:05:00.000Z',
      },
    ]);
    // The builder's result is not mutated.
    expect(report.comments).toEqual([]);
  });

  it('attaches a comment on an existing screenshot', () => {
    const report = buildBrowserEvidenceReport(
      input({ operations: [operation({ artifactPath: 'p.png', artifactHash: 'sha256:a' })] }),
    );

    const updated = addBrowserEvidenceComment(report, {
      commentId: 'comment-1',
      target: { kind: 'screenshot', screenshotId: 'evidence-1' },
      text: 'Looks wrong here',
      createdAt: '2026-12-05T08:05:00.000Z',
    });

    expect(updated.comments[0]?.target).toEqual({ kind: 'screenshot', screenshotId: 'evidence-1' });
  });

  it('refuses a comment whose target is not part of the report', () => {
    const report = buildBrowserEvidenceReport(input());

    expect(() =>
      addBrowserEvidenceComment(report, {
        commentId: 'comment-1',
        target: { kind: 'step', stepId: 'missing' },
        text: 'Hello',
        createdAt: '2026-12-05T08:05:00.000Z',
      }),
    ).toThrow('not in this report');
  });

  it('refuses a blank comment', () => {
    const report = buildBrowserEvidenceReport(input());

    expect(() =>
      addBrowserEvidenceComment(report, {
        commentId: 'comment-1',
        target: { kind: 'step', stepId: 'evidence-1' },
        text: '   ',
        createdAt: '2026-12-05T08:05:00.000Z',
      }),
    ).toThrow('empty');
  });

  it('drops the oldest comment once the cap is reached', () => {
    let report = buildBrowserEvidenceReport(input());
    for (let index = 0; index < MAX_BROWSER_EVIDENCE_COMMENTS + 1; index += 1) {
      report = addBrowserEvidenceComment(report, {
        commentId: `comment-${String(index)}`,
        target: { kind: 'step', stepId: 'evidence-1' },
        text: `Remark ${String(index)}`,
        createdAt: '2026-12-05T08:05:00.000Z',
      });
    }

    expect(report.comments).toHaveLength(MAX_BROWSER_EVIDENCE_COMMENTS);
    expect(report.comments[0]?.commentId).toBe('comment-1');
  });
});
