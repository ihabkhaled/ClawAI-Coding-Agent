import { copyrightMarkup } from './copyright-markup';
import { hasReportedWork } from './daily-report';
import { MAX_REPORT_COMMITS, MAX_REPORT_CONVERSATIONS } from './daily-report.constants';

import type { DailyReportPage } from './daily-report.types';

const RIGHT_TO_LEFT = /^(?:ar|fa|he|ur)\b/u;

const STYLE = `
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:1.5rem;max-width:48rem;margin:0 auto}
li{margin-block:.4rem;overflow-wrap:anywhere}
code,.muted,.copyright-notice{color:var(--vscode-descriptionForeground)}
a{color:var(--vscode-textLink-foreground)}
a:focus-visible{outline:1px solid var(--vscode-focusBorder)}
.summary{white-space:pre-wrap;overflow-wrap:anywhere}
footer{margin-block-start:2rem}`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

function note(text: string): string {
  return `<p class="muted">${escapeHtml(text)}</p>`;
}

function commitsMarkup({ report, labels, language }: DailyReportPage): string {
  if (report.commits === undefined) return note(labels.commitsUnavailable);
  if (report.commits.length === 0) return note(labels.noCommits);
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
  const rows = report.commits.map(({ hash, committedAt, subject }) => {
    const at = escapeHtml(time.format(new Date(committedAt)));
    const id = escapeHtml(hash.slice(0, 9));
    return `<li><code>${at} <bdi dir="ltr">${id}</bdi></code> <bdi>${escapeHtml(subject)}</bdi></li>`;
  });
  const cut = report.commitsCut ? note(labels.cut(String(MAX_REPORT_COMMITS))) : '';
  return `<ul>${rows.join('')}</ul>${cut}`;
}

function conversationsMarkup({ report, labels }: DailyReportPage): string {
  if (report.conversations.length === 0) return note(labels.noConversations);
  const rows = report.conversations.map(({ title, finished, stopped, unfinished }) => {
    const outcome = labels.outcome(String(finished), String(stopped), String(unfinished));
    return `<li><bdi>${escapeHtml(title)}</bdi><br><span class="muted">${escapeHtml(outcome)}</span></li>`;
  });
  const cut = report.conversationsCut ? note(labels.cut(String(MAX_REPORT_CONVERSATIONS))) : '';
  return `<ul>${rows.join('')}</ul>${cut}`;
}

function summaryMarkup({ report, labels, summary, summaryCommand }: DailyReportPage): string {
  if (!hasReportedWork(report)) return '';
  const heading = `<h2>${escapeHtml(labels.summary)}</h2>`;
  if (summary.state === 'writing') {
    return `${heading}<p role="status">${escapeHtml(labels.writing)}</p>`;
  }
  if (summary.state === 'written') {
    return `${heading}<p class="summary" dir="auto">${escapeHtml(summary.text)}</p>`;
  }
  const failed =
    summary.state === 'failed' ? `<p role="alert">${escapeHtml(summary.message)}</p>` : '';
  const link = `<a href="command:${escapeHtml(summaryCommand)}">${escapeHtml(labels.writeSummary)}</a>`;
  return `${heading}${failed}<p>${link}</p>${note(labels.summaryCost)}`;
}

/**
 * The page. It runs no script and loads nothing: a commit subject comes from a
 * repository, so it must not be able to fetch an image or run a command. The
 * summary is the one command link, and the panel allows no other.
 */
export function dailyReportHtml(page: DailyReportPage): string {
  const { labels, language } = page;
  const nonce = escapeHtml(page.nonce);
  const direction = RIGHT_TO_LEFT.test(language) ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${escapeHtml(language)}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(labels.title)}</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<main>
<h1>${escapeHtml(labels.title)}</h1>
<h2>${escapeHtml(labels.commits)}</h2>
${commitsMarkup(page)}
<h2>${escapeHtml(labels.conversations)}</h2>
${page.zeroRetention ? note(labels.retention) : ''}
${conversationsMarkup(page)}
${summaryMarkup(page)}
</main>
<footer>${copyrightMarkup(escapeHtml(labels.rightsReserved))}</footer>
</body>
</html>`;
}
