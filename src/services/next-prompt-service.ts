import { refusalCodeOf } from '../core/limit-refusal';
import {
  finishedConversations,
  mayOfferNextPrompt,
  nextPromptBaseline,
  nextPromptQuestion,
  parseNextPrompt,
} from '../core/next-prompt';
import {
  NEXT_PROMPT_REFUSAL_PAUSE_MS,
  NEXT_PROMPT_SETTLE_MS,
  NEXT_PROMPT_TIMEOUT_MS,
} from '../core/next-prompt.constants';

import type { NextPromptBaseline, NextPromptSnapshot } from '../core/next-prompt.types';
import type { NextPromptPorts, PendingNextPrompt } from './next-prompt-service.types';

/**
 * Suggests the user's next message once an answer is finished.
 *
 * The host only announces that work ended. A panel answers when it shows that
 * conversation with an empty message box, so nothing is spent on a suggestion
 * nobody would see, and one finished answer is asked about at most once.
 */
export class NextPromptService {
  private baseline: NextPromptBaseline | undefined;
  /** Conversations whose answer just finished and that were not asked about yet. */
  private readonly finished = new Set<string>();
  private pending: PendingNextPrompt | undefined;
  private timer: NodeJS.Timeout | undefined;
  private announced = false;
  private pausedUntil = 0;

  constructor(private readonly ports: NextPromptPorts) {}

  observe(snapshot: NextPromptSnapshot): void {
    if (snapshot.busy) {
      this.workStarted(snapshot);
      return;
    }
    if (this.isOutdated(snapshot)) this.stop();
    const { baseline } = this;
    if (baseline === undefined) return;
    this.baseline = undefined;
    if (!mayOfferNextPrompt(snapshot) || !this.mayAsk()) return;
    for (const threadId of finishedConversations(baseline, snapshot)) this.finished.add(threadId);
    if (this.finished.size === 0) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.announced = true;
      this.ports.publish({ type: 'finished' });
    }, NEXT_PROMPT_SETTLE_MS);
  }

  /** The suggestion for a conversation that just finished, or undefined. Never throws. */
  async suggest(threadId: string): Promise<string | undefined> {
    const snapshot = this.ports.snapshot();
    if (this.pending !== undefined || !mayOfferNextPrompt(snapshot) || !this.mayAsk()) {
      return undefined;
    }
    if (!this.finished.delete(threadId)) return undefined;
    // Taken last: a suggestion nobody asked for must not use any of today's allowance.
    if (this.ports.takeDaily?.() === false) return undefined;
    const pending: PendingNextPrompt = {
      threadId,
      userId: snapshot.user?.id,
      controller: new AbortController(),
    };
    this.pending = pending;
    try {
      return await this.ask(threadId, pending.controller.signal);
    } catch (error: unknown) {
      if (!pending.controller.signal.aborted) this.askFailed(error);
      return undefined;
    } finally {
      if (this.pending === pending) this.pending = undefined;
    }
  }

  /** The user started typing: the answer is no longer wanted, so stop paying for it. */
  drop(threadId: string): void {
    if (this.pending?.threadId === threadId) this.stop();
  }

  dispose(): void {
    this.stop();
    this.clearTimer();
    this.finished.clear();
  }

  private workStarted(snapshot: NextPromptSnapshot): void {
    this.stop();
    this.clearTimer();
    this.finished.clear();
    this.baseline ??= nextPromptBaseline(snapshot);
    if (!this.announced) return;
    this.announced = false;
    this.ports.publish({ type: 'clear' });
  }

  private async ask(threadId: string, signal: AbortSignal): Promise<string | undefined> {
    const question = nextPromptQuestion(await this.ports.messages(threadId));
    signal.throwIfAborted();
    if (question === undefined) return undefined;
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(NEXT_PROMPT_TIMEOUT_MS)]);
    const answer = await this.ports.ask(question, bounded);
    signal.throwIfAborted();
    return parseNextPrompt(answer);
  }

  private askFailed(error: unknown): void {
    if (refusalCodeOf(error) !== undefined) {
      this.pausedUntil = this.ports.now() + NEXT_PROMPT_REFUSAL_PAUSE_MS;
    }
    this.ports.failed(error);
  }

  private mayAsk(): boolean {
    return this.ports.now() >= this.pausedUntil && this.ports.enabled();
  }

  /** The question belongs to an account that is no longer signed in. */
  private isOutdated(snapshot: NextPromptSnapshot): boolean {
    if (this.pending === undefined) return false;
    return !snapshot.connected || snapshot.user?.id !== this.pending.userId;
  }

  private stop(): void {
    this.pending?.controller.abort();
    this.pending = undefined;
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
