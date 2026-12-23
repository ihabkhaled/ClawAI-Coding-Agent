import { parsePullRequestDiff, renderPullRequestDiff } from '../core/pull-request-diff';
import {
  checkPullRequestFindings,
  composePullRequestReviewPrompt,
  isReviewed,
  mergeReviewRecords,
  pullRequestListSchema,
  readReviewRecords,
  reviewPollDelay,
  selectPullRequests,
} from '../core/pull-request-review';
import {
  PULL_REQUEST_LIST_FIELDS,
  PULL_REQUEST_LIST_LIMIT,
  PULL_REQUEST_REVIEW_DIFF_CHARS,
  PULL_REQUEST_REVIEW_POLICY,
  REVIEW_REQUESTED_SEARCH,
  REVIEWED_BEFORE_SEARCH,
} from '../core/pull-request-review.constants';
import { failureDetail, parseGhJson, readPullRequest } from '../sdk/pr-tool-gh';

import type { Finding } from '../core/findings';
import type { RenderedPullRequestDiff } from '../core/pull-request-diff.types';
import type {
  PullRequestCandidate,
  PullRequestReviewRecord,
} from '../core/pull-request-review.types';
import type {
  PullRequestReviewDependencies,
  PullRequestReviewOutcome,
  PullRequestReviewRefusal,
  PullRequestReviewWorkspace,
} from './pull-request-review-service.types';

/** Why a review stopped early; carried as an error so every step can simply throw it. */
class ReviewRefused extends Error {
  constructor(readonly reason: PullRequestReviewRefusal) {
    super(reason);
  }
}

/**
 * Watches one repository for pull requests that want this person's review, and
 * reviews one when asked to (or by itself, when a second setting says so).
 *
 * A review is one question to a model that has no tools: the pull request is
 * text in a prompt, so nothing in it can be run, checked out or approved. The
 * answer is then held against the diff, and what does not match a shown line is
 * dropped. This class cannot write to GitHub at all: posting is a separate step
 * the person confirms.
 */
export class PullRequestReviewService {
  private watch: AbortController | undefined;
  private timer: unknown;
  private errors = 0;
  private automatic = 0;
  private reviewing = false;
  private readonly reported = new Map<string, readonly Finding[]>();

  constructor(private readonly dependencies: PullRequestReviewDependencies) {}

  /** Starts the watch, or starts it again with the current settings. */
  start(): void {
    this.stop();
    if (!this.dependencies.settings().enabled) return;
    this.errors = 0;
    const watch = new AbortController();
    this.watch = watch;
    this.schedule(watch.signal, PULL_REQUEST_REVIEW_POLICY.firstDelayMs);
  }

  /** Starts a watch that gave up; one that is running is left alone. */
  resume(): void {
    if (this.watch === undefined) this.start();
  }

  /** Ends the watch and any review it started by itself. */
  stop(): void {
    this.watch?.abort();
    this.watch = undefined;
    if (this.timer !== undefined) this.dependencies.timers.clear(this.timer);
    this.timer = undefined;
  }

  /** The open pull requests waiting for this person that were not reviewed at this commit. */
  async waiting(signal?: AbortSignal): Promise<readonly PullRequestCandidate[]> {
    const workspace = this.dependencies.workspace();
    if (workspace === undefined) return [];
    const { requested, reviewedBefore } = await this.list(workspace, signal);
    const records = this.records();
    const seen = new Set<number>();
    return [...requested, ...reviewedBefore].filter((candidate) => {
      if (candidate.draft || seen.has(candidate.number)) return false;
      seen.add(candidate.number);
      return !isReviewed(records, workspace.key, candidate);
    });
  }

  /** Reviews one pull request at the commit it was listed at. Never rejects. */
  async review(
    candidate: PullRequestCandidate,
    signal?: AbortSignal,
  ): Promise<PullRequestReviewOutcome> {
    const refuse = (reason: PullRequestReviewRefusal): PullRequestReviewOutcome => ({
      reviewed: false,
      candidate,
      reason,
    });
    const workspace = this.dependencies.workspace();
    if (workspace === undefined) return refuse('stopped');
    if (isReviewed(this.records(), workspace.key, candidate)) return refuse('already-reviewed');
    if (this.reviewing) return refuse('busy');
    this.reviewing = true;
    try {
      return await this.perform(workspace, candidate, signal);
    } catch (error: unknown) {
      if (signal?.aborted === true) return refuse('stopped');
      if (error instanceof ReviewRefused) return refuse(error.reason);
      this.dependencies.log(`Pull request review failed: ${String(error)}`);
      return refuse('failed');
    } finally {
      this.reviewing = false;
    }
  }

  /** Whether this signal still belongs to the running watch. */
  private isWatching(signal: AbortSignal): boolean {
    return this.watch?.signal === signal;
  }

  private schedule(signal: AbortSignal, delayMs: number): void {
    this.timer = this.dependencies.timers.set(() => {
      void this.poll(signal);
    }, delayMs);
  }

  private async poll(signal: AbortSignal): Promise<void> {
    if (!this.isWatching(signal)) return;
    try {
      const workspace = this.dependencies.workspace();
      if (workspace !== undefined) await this.check(workspace, signal);
      this.errors = 0;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.errors += 1;
      this.dependencies.log(`Checking for pull requests failed: ${String(error)}`);
    }
    // The watch may have been stopped or replaced while this check was running.
    if (!this.isWatching(signal)) return;
    if (this.errors >= PULL_REQUEST_REVIEW_POLICY.maxConsecutiveErrors) {
      this.stop();
      this.dependencies.notify.stopped();
      return;
    }
    const { intervalMs } = this.dependencies.settings();
    this.schedule(signal, reviewPollDelay(intervalMs, this.errors));
  }

  private async check(workspace: PullRequestReviewWorkspace, signal: AbortSignal): Promise<void> {
    const epoch = this.dependencies.epoch();
    const listed = await this.list(workspace, signal);
    signal.throwIfAborted();
    if (this.dependencies.epoch() !== epoch) return;
    const { fresh, baseline } = selectPullRequests({
      ...listed,
      records: this.records(),
      folder: workspace.key,
    });
    // Written down before anything is shown or started, so one commit is one offer.
    await this.remember(workspace, [...fresh, ...baseline], 'seen');
    const offered: PullRequestCandidate[] = [];
    for (const candidate of fresh) {
      if (this.mayStart(signal)) {
        this.automatic += 1;
        const outcome = await this.review(candidate, signal);
        // Turning the watch off is the person's own act; it needs no message.
        if (!signal.aborted) this.dependencies.notify.finished(outcome);
      } else {
        offered.push(candidate);
      }
    }
    if (offered.length > 0 && !signal.aborted) this.dependencies.notify.offer(offered);
  }

  private mayStart(signal: AbortSignal): boolean {
    if (signal.aborted || this.reviewing || !this.dependencies.settings().autoStart) return false;
    // Taken last: a review that does not start must not use any of today's allowance.
    const allowance = this.dependencies.automaticAllowance;
    return allowance === undefined
      ? this.automatic < PULL_REQUEST_REVIEW_POLICY.maxAutomaticReviews
      : allowance.take();
  }

  private async list(
    workspace: PullRequestReviewWorkspace,
    signal?: AbortSignal,
  ): Promise<{
    readonly requested: readonly PullRequestCandidate[];
    readonly reviewedBefore: readonly PullRequestCandidate[];
  }> {
    const requested = await this.search(workspace, REVIEW_REQUESTED_SEARCH, signal);
    const reviewedBefore = await this.search(workspace, REVIEWED_BEFORE_SEARCH, signal);
    return { requested, reviewedBefore };
  }

  private async search(
    workspace: PullRequestReviewWorkspace,
    query: string,
    signal?: AbortSignal,
  ): Promise<readonly PullRequestCandidate[]> {
    const limit = String(PULL_REQUEST_LIST_LIMIT);
    const result = await this.dependencies.gh(
      [
        'pr',
        'list',
        '--state',
        'open',
        '--search',
        query,
        '--limit',
        limit,
        '--json',
        PULL_REQUEST_LIST_FIELDS,
      ],
      workspace.path,
      signal,
    );
    const rows =
      result.exitCode === 0 ? parseGhJson(pullRequestListSchema, result.stdout) : undefined;
    if (rows === undefined) throw new Error(failureDetail(result, 'gh pr list failed'));
    return rows;
  }

  private async perform(
    workspace: PullRequestReviewWorkspace,
    candidate: PullRequestCandidate,
    signal?: AbortSignal,
  ): Promise<PullRequestReviewOutcome> {
    const epoch = this.dependencies.epoch();
    const description = await this.descriptionAt(workspace, candidate, signal);
    const { diff, omitted } = await this.readDiff(workspace, candidate, signal);
    // The diff belongs to whatever the head was while it was read; if that moved, it is another commit's.
    await this.descriptionAt(workspace, candidate, signal);
    this.assertCurrent(epoch, signal);
    const answer = await this.dependencies.models.ask(
      {
        title: `Pull request review #${String(candidate.number)}`,
        prompt: composePullRequestReviewPrompt({
          candidate,
          description,
          diff,
          nonce: this.dependencies.nonce(),
        }),
      },
      signal,
    );
    this.assertCurrent(epoch, signal);
    const checked = checkPullRequestFindings(answer, candidate.number, diff);
    if (checked === undefined) throw new ReviewRefused('unreadable-answer');
    this.report(workspace, candidate, checked.findings);
    await this.remember(workspace, [candidate], 'reviewed');
    return { reviewed: true, candidate, workspace, ...checked, omitted };
  }

  /** The description of an open pull request whose head is still the listed commit. */
  private async descriptionAt(
    workspace: PullRequestReviewWorkspace,
    candidate: PullRequestCandidate,
    signal?: AbortSignal,
  ): Promise<string> {
    const view = await readPullRequest(
      this.dependencies.gh,
      candidate.number,
      workspace.path,
      signal,
    );
    if (view === undefined) throw new Error('The pull request could not be read');
    if (view.headCommit !== candidate.commit || view.state !== 'OPEN') {
      throw new ReviewRefused('changed');
    }
    return view.body;
  }

  private async readDiff(
    workspace: PullRequestReviewWorkspace,
    candidate: PullRequestCandidate,
    signal?: AbortSignal,
  ): Promise<{ readonly diff: RenderedPullRequestDiff; readonly omitted: number }> {
    const result = await this.dependencies.gh(
      ['pr', 'diff', String(candidate.number), '--color=never'],
      workspace.path,
      signal,
    );
    if (result.exitCode !== 0) throw new Error(failureDetail(result, 'gh pr diff failed'));
    const parsed = parsePullRequestDiff(result.stdout);
    const diff = renderPullRequestDiff(
      parsed,
      PULL_REQUEST_REVIEW_DIFF_CHARS,
      this.dependencies.isExcluded(workspace),
    );
    if (diff.lines.size === 0) throw new ReviewRefused('nothing-readable');
    return { diff, omitted: diff.omitted.length + parsed.unreadable };
  }

  private assertCurrent(epoch: string, signal?: AbortSignal): void {
    if (signal?.aborted === true || this.dependencies.epoch() !== epoch) {
      throw new ReviewRefused('stopped');
    }
  }

  /** Replaces what an earlier commit of the same pull request was told. */
  private report(
    workspace: PullRequestReviewWorkspace,
    candidate: PullRequestCandidate,
    findings: readonly Finding[],
  ): void {
    const key = `${workspace.key}#${String(candidate.number)}`;
    this.dependencies.findings.discard(this.reported.get(key) ?? []);
    if (findings.length > 0) this.dependencies.findings.record(findings);
    this.reported.set(key, findings);
  }

  private records(): readonly PullRequestReviewRecord[] {
    return readReviewRecords(this.dependencies.records.read());
  }

  private async remember(
    workspace: PullRequestReviewWorkspace,
    candidates: readonly PullRequestCandidate[],
    state: PullRequestReviewRecord['state'],
  ): Promise<void> {
    if (candidates.length === 0) return;
    const added = candidates.map((candidate) => ({
      folder: workspace.key,
      number: candidate.number,
      commit: candidate.commit,
      state,
    }));
    await this.dependencies.records.write(mergeReviewRecords(this.records(), added));
  }
}
