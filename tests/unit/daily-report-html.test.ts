import { describe, expect, it } from 'vitest';

import { reportDay } from '../../src/core/daily-report';
import { dailyReportHtml } from '../../src/core/daily-report-html';

import type {
  DailyReport,
  DailyReportLabels,
  DailyReportPage,
  DailyReportSummary,
} from '../../src/core/daily-report.types';

const labels: DailyReportLabels = {
  title: 'LABEL-title',
  commits: 'LABEL-commits',
  noCommits: 'LABEL-no-commits',
  commitsUnavailable: 'LABEL-unavailable',
  conversations: 'LABEL-conversations',
  noConversations: 'LABEL-no-conversations',
  outcome: (finished, stopped, unfinished) => `OUT ${finished}/${stopped}/${unfinished}`,
  cut: (shown) => `CUT ${shown}`,
  retention: 'LABEL-retention',
  summary: 'LABEL-summary',
  writeSummary: 'LABEL-write',
  summaryCost: 'LABEL-cost',
  writing: 'LABEL-writing',
  rightsReserved: 'LABEL-rights',
};

const EVIL = '<img src=x onerror=alert(1)> "quoted" & more';

function page(
  report: Partial<DailyReport> = {},
  summary: DailyReportSummary = { state: 'offered' },
  extra: Partial<DailyReportPage> = {},
): string {
  return dailyReportHtml({
    report: {
      day: reportDay(new Date(2026, 11, 23)),
      commits: [],
      commitsCut: false,
      conversations: [],
      conversationsCut: false,
      ...report,
    },
    labels,
    summary,
    zeroRetention: false,
    language: 'en',
    nonce: 'NONCE123',
    summaryCommand: 'clawAI.summarizeDailyReport',
    ...extra,
  });
}

const commit = { hash: 'a'.repeat(40), committedAt: new Date(2026, 11, 23, 10).toISOString() };

describe('dailyReportHtml', () => {
  it('runs no script and loads nothing', () => {
    const html = page({ commits: [{ ...commit, subject: EVIL }] });

    expect(html).toContain("default-src 'none'; style-src 'nonce-NONCE123';");
    expect(html).not.toMatch(/<script/iu);
    expect(html).not.toMatch(/<img/iu);
  });

  it('escapes a commit subject and a conversation title', () => {
    const html = page({
      commits: [{ ...commit, subject: EVIL }],
      conversations: [{ title: EVIL, finished: 1, stopped: 0, unfinished: 0 }],
    });

    expect(html.split('&lt;img src=x onerror=alert(1)&gt;')).toHaveLength(3);
    expect(html).toContain('&quot;quoted&quot; &amp; more');
  });

  it('shows the short hash and the outcome counts', () => {
    const html = page({
      commits: [{ ...commit, subject: 'Fix it' }],
      conversations: [{ title: 'Talk', finished: 2, stopped: 1, unfinished: 3 }],
    });

    expect(html).toContain('aaaaaaaaa</bdi>');
    expect(html).not.toContain('a'.repeat(10));
    expect(html).toContain('OUT 2/1/3');
  });

  it('tells an empty day, an unreadable git and a cut list apart', () => {
    expect(page()).toContain('LABEL-no-commits');
    expect(page()).toContain('LABEL-no-conversations');
    expect(page({ commits: undefined })).toContain('LABEL-unavailable');
    expect(page({ commits: [{ ...commit, subject: 'x' }], commitsCut: true })).toContain('CUT 200');
    expect(
      page({
        conversationsCut: true,
        conversations: [{ title: 't', finished: 1, stopped: 0, unfinished: 0 }],
      }),
    ).toContain('CUT 100');
  });

  it('says so when zero retention hides earlier runs', () => {
    expect(page({}, { state: 'offered' }, { zeroRetention: true })).toContain('LABEL-retention');
    expect(page()).not.toContain('LABEL-retention');
  });

  it('offers the summary as the one command link, with its cost, only when there is work', () => {
    const work = { conversations: [{ title: 't', finished: 1, stopped: 0, unfinished: 0 }] };
    const html = page(work);

    expect(html).toContain('href="command:clawAI.summarizeDailyReport"');
    expect(html).toContain('LABEL-cost');
    expect(html.match(/href="command:/gu)).toHaveLength(1);
    expect(page()).not.toContain('LABEL-summary');
  });

  it('shows a summary as text, a failure as an alert and the wait as a status', () => {
    const work = { conversations: [{ title: 't', finished: 1, stopped: 0, unfinished: 0 }] };

    const written = page(work, { state: 'written', text: EVIL });
    expect(written).toContain('&lt;img');
    expect(written).not.toContain('command:');

    expect(page(work, { state: 'writing' })).toContain('role="status"');
    const failed = page(work, { state: 'failed', message: '<b>no</b>' });
    expect(failed).toContain('role="alert">&lt;b&gt;no&lt;/b&gt;');
    expect(failed).toContain('command:clawAI.summarizeDailyReport');
  });

  it('reads right to left for Arabic and Persian, and escapes the language', () => {
    expect(page({}, { state: 'offered' }, { language: 'ar' })).toContain('dir="rtl"');
    expect(page({}, { state: 'offered' }, { language: 'fa-IR' })).toContain('dir="rtl"');
    expect(page({}, { state: 'offered' }, { language: 'de' })).toContain('dir="ltr"');
    expect(page({}, { state: 'offered' }, { language: '"><script>' })).not.toContain('<script>');
  });

  it('carries the copyright notice', () => {
    expect(page()).toContain('LABEL-rights');
  });
});
