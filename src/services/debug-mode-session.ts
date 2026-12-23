import { debugEvidencePrompt, debugStartPrompt } from '../core/debug-mode-prompt';

import type { ProbeEvidence } from '../core/debug-probes.types';
import type {
  DebugModePorts,
  DebugModeView,
  DebugPhase,
  DebugRecord,
  DebugStartRequest,
  ProbeScan,
} from './debug-mode.types';
import type { GoalConversation, GoalTurnOutcome } from './goal-mode-runner.types';

interface ActiveSession {
  readonly record: DebugRecord;
  phase: DebugPhase;
  controller: AbortController;
  scan: ProbeScan;
  conversation?: GoalConversation;
}

const NOTHING_FOUND: ProbeScan = { files: [], complete: true };

/**
 * One debug session at a time, and the promise that its temporary lines go.
 *
 * The record is saved before the first line can be written and is cleared in
 * one place only: after a search of the files found none left, or when the
 * user says to keep them. What the model says about its own clean-up is never
 * asked. A run that fails, is stopped or is cut off by a reload ends in the
 * same search.
 */
export class DebugModeSession {
  private active: ActiveSession | undefined;
  private disposed = false;

  constructor(private readonly ports: DebugModePorts) {}

  get view(): DebugModeView | undefined {
    return this.active === undefined ? undefined : this.viewOf(this.active);
  }

  /** False when a session is already open. Settles when the first turn is over. */
  async start({ description, reproduction, record }: DebugStartRequest): Promise<boolean> {
    if (this.active !== undefined) return false;
    const session = this.open(record);
    // Not saved means not cleaned up after a reload, so nothing starts.
    try {
      await this.ports.save(record);
    } catch (error: unknown) {
      this.active = undefined;
      this.ports.changed(undefined);
      throw error;
    }
    await this.turn(
      session,
      debugStartPrompt(description, record.tag, reproduction),
      reproduction === 'user',
      () => this.ports.openConversation(description),
    );
    return true;
  }

  /** The user made the bug happen; `undefined` evidence means nothing was printed. */
  async reproduced(evidence: ProbeEvidence | undefined): Promise<void> {
    const session = this.idle();
    const conversation = session?.conversation;
    if (session === undefined || conversation === undefined) return;
    await this.turn(session, debugEvidencePrompt(session.record.tag, evidence), false, () =>
      Promise.resolve(conversation),
    );
  }

  /** Deletes what can be deleted safely, then searches again. */
  async remove(): Promise<void> {
    const session = this.idle();
    if (session === undefined) return;
    this.enter(session, 'cleaning');
    try {
      await this.ports.remove(session.record, session.scan.files);
    } catch (error: unknown) {
      this.ports.failed(error);
    }
    await this.settle(session, false, false);
  }

  async recheck(): Promise<void> {
    const session = this.idle();
    if (session === undefined) return;
    this.enter(session, 'cleaning');
    await this.settle(session, false, false);
  }

  /** The user's own decision to leave the lines where they are. */
  async keep(): Promise<void> {
    const session = this.idle();
    if (session !== undefined) await this.close(session);
  }

  /** Cancels the turn in progress. Its end leads to the search like any other. */
  stop(): void {
    this.active?.controller.abort();
  }

  /** Picks up a session that a reload or a crash cut off. */
  async resume(record: DebugRecord): Promise<void> {
    if (this.active !== undefined) return;
    await this.settle(this.open(record), true, false);
  }

  /** The window is going away: the record stays, so the next one finishes the clean-up. */
  dispose(): void {
    this.disposed = true;
    this.stop();
  }

  private open(record: DebugRecord): ActiveSession {
    const session: ActiveSession = {
      record,
      phase: 'running',
      controller: new AbortController(),
      scan: NOTHING_FOUND,
    };
    this.active = session;
    this.ports.changed(this.viewOf(session));
    return session;
  }

  /** The session, when no turn or clean-up is under way. */
  private idle(): ActiveSession | undefined {
    const session = this.active;
    return session?.phase === 'waiting' || session?.phase === 'leftovers' ? session : undefined;
  }

  private async turn(
    session: ActiveSession,
    prompt: string,
    waits: boolean,
    conversation: () => Promise<GoalConversation>,
  ): Promise<void> {
    session.controller = new AbortController();
    const { signal } = session.controller;
    this.enter(session, 'running');
    let outcome: GoalTurnOutcome = 'failed';
    try {
      session.conversation = await conversation();
      signal.throwIfAborted();
      outcome = await this.ports.runTurn(prompt, session.conversation, signal);
    } catch (error: unknown) {
      if (!signal.aborted) this.ports.failed(error);
    }
    const completed = outcome === 'completed' && !signal.aborted;
    await this.settle(session, !completed, waits && completed);
  }

  private async settle(session: ActiveSession, early: boolean, waits: boolean): Promise<void> {
    if (this.disposed) return;
    try {
      session.scan = await this.ports.scan(session.record);
    } catch (error: unknown) {
      this.ports.failed(error);
      session.scan = { files: [], complete: false };
    }
    if (session.scan.files.length === 0 && session.scan.complete) {
      await this.close(session);
      this.ports.notify({ kind: 'clean', early });
      return;
    }
    this.enter(session, waits ? 'waiting' : 'leftovers');
    const view = this.viewOf(session);
    if (view.lineCount === 0) this.ports.notify({ kind: 'unchecked', view });
    else this.ports.notify({ kind: waits ? 'waiting' : 'leftovers', view });
  }

  private async close(session: ActiveSession): Promise<void> {
    if (this.active === session) this.active = undefined;
    this.ports.changed(undefined);
    await this.ports.save(undefined);
  }

  private enter(session: ActiveSession, phase: DebugPhase): void {
    session.phase = phase;
    this.ports.changed(this.viewOf(session));
  }

  private viewOf({ conversation, phase, record, scan }: ActiveSession): DebugModeView {
    const lines = scan.files.flatMap((file) => file.lines);
    return {
      phase,
      tag: record.tag,
      files: scan.files,
      lineCount: lines.length,
      removableCount: lines.filter(({ removable }) => removable).length,
      canContinue: conversation !== undefined,
    };
  }
}
