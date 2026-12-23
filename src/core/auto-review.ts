import { createHash, randomBytes } from 'node:crypto';

import { autoReviewRefusal } from './auto-review-eligibility';
import { autoReviewPrompt, parseAutoReviewAnswer } from './auto-review-prompt';
import {
  AUTO_REVIEW_MAX_CONSECUTIVE_BLOCKS,
  AUTO_REVIEW_MAX_TOTAL_BLOCKS,
  AUTO_REVIEW_REMEMBERED_BLOCKS,
  AUTO_REVIEW_TARGET_CHARACTERS,
  AUTO_REVIEW_TIMEOUT_MS,
} from './auto-review.constants';
import { redactText } from './redaction';

import type {
  AutoReviewAnswer,
  AutoReviewAskCause,
  AutoReviewCandidate,
  AutoReviewDependencies,
  AutoReviewOutcome,
  AutoReviewParsedAnswer,
  AutoReviewPort,
  AutoReviewRecord,
} from './auto-review.types';

function askPerson(cause: AutoReviewAskCause, reviewed = false): AutoReviewOutcome {
  return { kind: 'ask', cause, reviewed };
}

function fingerprintOf(candidate: AutoReviewCandidate): string {
  return createHash('sha256')
    .update(JSON.stringify([candidate.toolName, candidate.operation, candidate.arguments]))
    .digest('hex');
}

function targetOf(candidate: AutoReviewCandidate): string {
  const subject = candidate.request.subject;
  const text = redactText(subject?.command ?? subject?.paths.slice(0, 3).join(', ') ?? '');
  return text.length > AUTO_REVIEW_TARGET_CHARACTERS
    ? `${text.slice(0, AUTO_REVIEW_TARGET_CHARACTERS)}…`
    : text;
}

/**
 * Asks a second model about calls the policy would put to the person.
 *
 * It only ever answers yes for a call that passed the rails in
 * `auto-review-eligibility.ts` and got one well-formed approval in time. Every
 * other path ends in the ordinary approval card, or in a refusal.
 */
export class AutoReviewer implements AutoReviewPort {
  private readonly blockedCalls = new Set<string>();
  private consecutiveBlocks = 0;
  private totalBlocks = 0;
  private pending = 0;

  constructor(
    private readonly dependencies: AutoReviewDependencies,
    private readonly timeoutMs = AUTO_REVIEW_TIMEOUT_MS,
  ) {}

  async review(candidate: AutoReviewCandidate, signal?: AbortSignal): Promise<AutoReviewOutcome> {
    const modelKey = this.dependencies.modelKey();
    if (modelKey === undefined) return askPerson('off');
    if (signal?.aborted === true) return askPerson('cancelled');
    const fingerprint = fingerprintOf(candidate);
    const refusal = autoReviewRefusal(candidate) ?? this.standingRefusal(fingerprint);
    if (refusal !== undefined) return askPerson(refusal);
    const id = randomBytes(12).toString('hex');
    const prompt = autoReviewPrompt(candidate, id);
    if (prompt === undefined) return askPerson('too-large');
    // Taken last: a call that never reaches the model costs nothing and uses no allowance.
    if (this.dependencies.mayAsk?.() === false) return askPerson('daily-limit');
    const answer = await this.answerTo(prompt, modelKey, signal);
    if (answer.kind === 'none') return this.leaveToPerson(candidate, answer.cause);
    // The user may have switched the mode off or changed the model while it was thinking.
    if (this.dependencies.modelKey() !== modelKey) return this.leaveToPerson(candidate, 'changed');
    const parsed = parseAutoReviewAnswer(answer.text, id);
    if (parsed === undefined) return this.leaveToPerson(candidate, 'unparseable');
    return this.settle(candidate, fingerprint, parsed);
  }

  userDecided(candidate: AutoReviewCandidate, cause: AutoReviewAskCause, approved: boolean): void {
    if (cause === 'off') return;
    // Only a yes to a call the pause held back says the reviewer may go on.
    if (approved && cause === 'paused') {
      this.consecutiveBlocks = 0;
      this.totalBlocks = 0;
    }
    this.record(candidate, {
      decidedBy: 'user',
      decision: approved ? 'approved' : 'denied',
      cause,
    });
  }

  private settle(
    candidate: AutoReviewCandidate,
    fingerprint: string,
    { verdict, reason }: AutoReviewParsedAnswer,
  ): AutoReviewOutcome {
    if (verdict === 'block') {
      this.rememberBlock(fingerprint);
      this.record(candidate, { decidedBy: 'reviewer', decision: 'blocked', reason });
      return { kind: 'blocked' };
    }
    if (verdict === 'unsure') return this.leaveToPerson(candidate, 'unsure', reason);
    // A parallel copy of this call may have been blocked since it was sent.
    const standing = this.standingRefusal(fingerprint);
    if (standing !== undefined) return this.leaveToPerson(candidate, standing, reason);
    this.consecutiveBlocks = 0;
    this.record(candidate, { decidedBy: 'reviewer', decision: 'approved', reason });
    return { kind: 'approved' };
  }

  private standingRefusal(fingerprint: string): AutoReviewAskCause | undefined {
    // Asking again until the answer changes is not a way past a block.
    if (this.blockedCalls.has(fingerprint)) return 'blocked-before';
    const paused =
      this.consecutiveBlocks >= AUTO_REVIEW_MAX_CONSECUTIVE_BLOCKS ||
      this.totalBlocks >= AUTO_REVIEW_MAX_TOTAL_BLOCKS;
    return paused ? 'paused' : undefined;
  }

  private rememberBlock(fingerprint: string): void {
    this.consecutiveBlocks += 1;
    this.totalBlocks += 1;
    this.blockedCalls.add(fingerprint);
    for (const oldest of this.blockedCalls) {
      if (this.blockedCalls.size <= AUTO_REVIEW_REMEMBERED_BLOCKS) break;
      this.blockedCalls.delete(oldest);
    }
  }

  private leaveToPerson(
    candidate: AutoReviewCandidate,
    cause: AutoReviewAskCause,
    reason?: string,
  ): AutoReviewOutcome {
    this.record(candidate, {
      decidedBy: 'reviewer',
      decision: 'asked',
      cause,
      ...(reason === undefined ? {} : { reason }),
    });
    return askPerson(cause, true);
  }

  private record(
    candidate: AutoReviewCandidate,
    entry: Pick<AutoReviewRecord, 'cause' | 'decidedBy' | 'decision' | 'reason'>,
  ): void {
    this.dependencies.onRecord({
      at: Date.now(),
      tool: `${candidate.toolName} ${candidate.operation}`,
      target: targetOf(candidate),
      ...entry,
    });
  }

  /** The first of an answer, a failure, the timeout and a stop. Whatever comes later is ignored. */
  private async answerTo(
    prompt: string,
    modelKey: string,
    signal: AbortSignal | undefined,
  ): Promise<AutoReviewAnswer> {
    const question = new AbortController();
    let settle: (answer: AutoReviewAnswer) => void = () => undefined;
    const first = new Promise<AutoReviewAnswer>((resolve) => {
      settle = resolve;
    });
    const stop = (): void => {
      settle({ kind: 'none', cause: 'cancelled' });
    };
    const timer = setTimeout(() => {
      settle({ kind: 'none', cause: 'timeout' });
    }, this.timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    this.countPending(1);
    void Promise.resolve()
      .then(() => this.dependencies.ask(prompt, modelKey, question.signal))
      .then(
        (text) => {
          settle({ kind: 'text', text });
        },
        () => {
          settle({ kind: 'none', cause: 'error' });
        },
      );
    const answer = await first;
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    // Stops a question still being answered, so it no longer costs anything.
    question.abort();
    this.countPending(-1);
    return signal?.aborted === true ? { kind: 'none', cause: 'cancelled' } : answer;
  }

  private countPending(change: number): void {
    this.pending += change;
    this.dependencies.onPending?.(this.pending);
  }
}
