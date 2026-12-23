import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import {
  MAX_BROWSER_EVIDENCE_COMMENT_CHARS,
  MAX_BROWSER_EVIDENCE_REPORTS,
} from '../core/browser-evidence-report.constants';
import { browserEvidenceCommentTargetSchema } from '../core/browser-evidence-report.schema';

import { recordBrowserEvidenceComment } from './browser-evidence-comment';
import { toBrowserEvidenceViewModel } from './browser-evidence-view-model';

import type { BrowserEvidenceReport } from '../core/browser-evidence-report.types';
import type { BrowserEvidenceFollowUpMessage } from './browser-evidence-comment.types';
import type {
  BrowserEvidenceFollowUp,
  BrowserEvidenceIndexEntry,
  BrowserEvidencePanelMessage,
  BrowserEvidencePanelOptions,
  BrowserEvidencePanelReply,
} from './browser-evidence-panel.types';
import type { BrowserEvidenceStore } from './browser-evidence-store';

const idSchema = z.string().min(1).max(200);

const inboundSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open'), threadId: idSchema }).strict(),
  z.object({ kind: z.literal('image'), reportId: idSchema, screenshotId: idSchema }).strict(),
  z
    .object({
      kind: z.literal('comment'),
      reportId: idSchema,
      target: browserEvidenceCommentTargetSchema,
      text: z.string().trim().min(1).max(MAX_BROWSER_EVIDENCE_COMMENT_CHARS),
    })
    .strict(),
]);

type CommentRequest = Extract<z.infer<typeof inboundSchema>, { kind: 'comment' }>;

function reportMessage(
  report: BrowserEvidenceReport,
  threadId: string,
): BrowserEvidencePanelMessage {
  return { kind: 'report', threadId, report: toBrowserEvidenceViewModel(report) };
}

/**
 * The host side of the browser evidence panel (item 15, "Browser evidence
 * walkthrough"): shows a conversation's latest report, hands over a screenshot
 * when asked, and sends a comment back to the conversation.
 *
 * A panel may name only a report in this workspace's index, so it cannot read
 * one that another project left on the same computer.
 */
export class BrowserEvidencePanel {
  constructor(
    private readonly store: BrowserEvidenceStore,
    private readonly options: BrowserEvidencePanelOptions,
  ) {}

  /** A run's report was written: remember whose it is and show it. */
  async saved(report: BrowserEvidenceReport): Promise<void> {
    const { reportId, threadId } = report;
    if (threadId === undefined) return;
    const others = this.options.index.read().filter((entry) => entry.reportId !== reportId);
    await this.options.index.write(
      [...others, { reportId, threadId }].slice(-MAX_BROWSER_EVIDENCE_REPORTS),
    );
    await this.options.broadcast(reportMessage(report, threadId));
  }

  async handle(payload: unknown, panel: BrowserEvidencePanelReply): Promise<void> {
    const parsed = inboundSchema.safeParse(payload);
    if (!parsed.success) return;
    const request = parsed.data;
    if (request.kind === 'open') await this.open(request.threadId, panel);
    else if (request.kind === 'image') {
      await panel.reply({
        kind: 'image',
        reportId: request.reportId,
        screenshotId: request.screenshotId,
        source: await this.imageSource(request.reportId, request.screenshotId),
      });
    } else await this.comment(request, panel);
  }

  private async open(threadId: string, panel: BrowserEvidencePanelReply): Promise<void> {
    const entry = this.options.index
      .read()
      .filter((candidate) => candidate.threadId === threadId)
      .at(-1);
    const report = entry === undefined ? undefined : await this.store.load(entry.reportId);
    if (report !== undefined) await panel.reply(reportMessage(report, threadId));
  }

  private known(reportId: string): BrowserEvidenceIndexEntry | undefined {
    return this.options.index.read().find((entry) => entry.reportId === reportId);
  }

  private async imageSource(reportId: string, screenshotId: string): Promise<string | null> {
    const report = this.known(reportId) === undefined ? undefined : await this.store.load(reportId);
    const bytes =
      report === undefined ? undefined : await this.store.readScreenshot(report, screenshotId);
    return bytes === undefined
      ? null
      : `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  }

  private async comment(request: CommentRequest, panel: BrowserEvidencePanelReply): Promise<void> {
    try {
      const entry = this.known(request.reportId);
      if (entry === undefined) throw this.gone();
      const send = this.options.prepareTurn(entry.threadId, panel.sessionId);
      const { report, followUp } = await this.record(request);
      const turn = await this.turnOf(report, followUp);
      await this.options.broadcast(reportMessage(report, entry.threadId));
      await panel.reply({ kind: 'comment-sent' });
      await send(turn);
    } catch (error: unknown) {
      await panel.reply({
        kind: 'comment-failed',
        message: error instanceof Error ? error.message : vscode.l10n.t('ClawAI request failed.'),
      });
    }
  }

  private record(request: CommentRequest): Promise<{
    readonly report: BrowserEvidenceReport;
    readonly followUp: BrowserEvidenceFollowUpMessage;
  }> {
    return this.store.exclusive(async () => {
      const current = await this.store.load(request.reportId);
      if (current === undefined) throw this.gone();
      const { report, followUp } = recordBrowserEvidenceComment(current, {
        commentId: `comment-${randomUUID()}`,
        target: request.target,
        text: request.text,
        createdAt: (this.options.now?.() ?? new Date()).toISOString(),
      });
      return { report: await this.store.save(report, new Map()), followUp };
    });
  }

  private async turnOf(
    report: BrowserEvidenceReport,
    followUp: BrowserEvidenceFollowUpMessage,
  ): Promise<BrowserEvidenceFollowUp> {
    const { screenshotId, text } = followUp;
    if (screenshotId === undefined || !this.options.attachesImages()) return { text };
    const bytes = await this.store.readScreenshot(report, screenshotId);
    return bytes === undefined
      ? { text }
      : { text, screenshot: { filename: `browser-check-${screenshotId}.png`, bytes } };
  }

  private gone(): Error {
    return new Error(vscode.l10n.t('This browser check is no longer stored on this computer.'));
  }
}
