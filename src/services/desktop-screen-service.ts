import { randomUUID } from 'node:crypto';

import { DesktopRefusal } from '../core/desktop-refusal';
import { desktopAdmissionKind, desktopRisks } from '../core/desktop-screen-gate';
import { desktopReceiptArguments } from '../core/desktop-screen-receipt';
import { sameDesktopBinding } from '../core/desktop-screen-session';
import { DESKTOP_UNTRUSTED_NOTICE } from '../core/desktop-screen.constants';
import { parseDesktopOperation } from '../core/desktop-screen.schema';

import {
  displayTarget,
  performDesktopAction,
  prepareDesktopAction,
  type DesktopObservation,
  type LiveDesktopOperation,
  type PreparedDesktopAction,
} from './desktop-screen-actions';
import { DesktopSession } from './desktop-session';

import type { DesktopOperation } from '../core/desktop-screen.schema';
import type {
  DesktopInjectionCategory,
  DesktopReceipt,
  DesktopRefusalCode,
  DesktopRiskReason,
  DesktopSessionState,
  DesktopStopReason,
  DesktopBlockCode,
} from '../core/desktop-screen.types';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { DesktopScreenDependencies } from './desktop-screen.types';
import type { RuntimeToolExecutionOutput } from './runtime-tool-dispatcher';

/** What a call gathered on its way, for its receipt. */
interface CallNotes {
  approved: boolean;
  risks: readonly DesktopRiskReason[];
  injection: readonly DesktopInjectionCategory[];
}

type CallResult = Pick<RuntimeToolExecutionOutput, 'fileIds' | 'structured'>;
type DesktopCall = Pick<ToolInvocation, 'arguments' | 'invocationId' | 'operation' | 'runId'>;

/**
 * `desktop.screen` (ADR 0010, F030): looks at and operates a desktop that exists only
 * inside a container this service started. There is no path from here to the user's own
 * screen: every effect is a message to the driver in that container.
 *
 * Each call passes, in this order: arguments, gates, one-shot id, session and consent,
 * limits, hard denials, the user's answer, and the gates and limits again.
 */
export class DesktopScreenService {
  private session: DesktopSession | undefined;
  /** A run gets one session. After it ended, by whatever cause, the run cannot open another. */
  private readonly spentRuns = new Set<string>();
  private readonly seenInvocations = new Set<string>();
  /** Salts the hash of refused text when there is no session to do it. */
  private readonly spareSalt = randomUUID();
  private busy = false;
  private sequence = 0;

  constructor(private readonly dependencies: DesktopScreenDependencies) {}

  get state(): DesktopSessionState {
    return this.session?.state ?? 'idle';
  }

  /** The run the open session belongs to, so the host can end it with the run. */
  get runId(): string | undefined {
    return this.session?.binding.runId;
  }

  async execute(call: DesktopCall, signal?: AbortSignal): Promise<RuntimeToolExecutionOutput> {
    const startedAt = this.dependencies.now();
    const operation = parseDesktopOperation(call.operation, call.arguments);
    if (operation === undefined) return this.refused(call.operation, 'INVALID_ARGUMENTS');
    const notes: CallNotes = { approved: false, risks: [], injection: [] };
    const cancelled = (): void => void this.stop('run-ended');
    signal?.addEventListener('abort', cancelled, { once: true });
    try {
      signal?.throwIfAborted();
      const result = await this.admit(operation, call, notes);
      this.receipt(operation, 'done', startedAt, notes);
      return this.output(operation.operation, result, notes);
    } catch (error: unknown) {
      const code = await this.failure(error);
      this.receipt(operation, code, startedAt, notes);
      signal?.throwIfAborted();
      return this.refused(operation.operation, code);
    } finally {
      signal?.removeEventListener('abort', cancelled);
    }
  }

  /** The kill switch. Safe to call at any time, any number of times. */
  async stop(reason: DesktopStopReason): Promise<void> {
    const session = this.session;
    if (session === undefined) return;
    await session.stop(reason);
    this.forget(session);
  }

  /** Ends the session when any gate, or anything its consent was bound to, has changed. */
  refresh(): void {
    const session = this.session;
    if (session === undefined) return;
    if (this.dependencies.block() !== undefined || !this.stillBound(session))
      void this.stop('context-changed');
  }

  private async admit(
    operation: DesktopOperation,
    call: DesktopCall,
    notes: CallNotes,
  ): Promise<CallResult> {
    this.assertOpenGates();
    if (this.seenInvocations.has(call.invocationId)) throw new DesktopRefusal('REPLAYED');
    this.seenInvocations.add(call.invocationId);
    if (operation.operation === 'stop') {
      await this.stop('agent');
      return { structured: {} };
    }
    if (this.busy) throw new DesktopRefusal('BUSY');
    this.busy = true;
    try {
      return await this.run(await this.sessionFor(call.runId), operation, notes);
    } finally {
      this.busy = false;
    }
  }

  /** Why the tool is off right now, or undefined. */
  blockedBy(): DesktopBlockCode | undefined {
    return this.dependencies.block();
  }

  private assertOpenGates(): void {
    const block = this.dependencies.block();
    if (block === undefined) return;
    void this.stop('context-changed');
    throw new DesktopRefusal(block);
  }

  private stillBound(session: DesktopSession): boolean {
    return sameDesktopBinding(session.binding, this.dependencies.binding(session.binding.runId));
  }

  private forget(session: DesktopSession): void {
    if (this.session === session) this.session = undefined;
  }

  private async sessionFor(runId: string): Promise<DesktopSession> {
    const current = this.session;
    if (current !== undefined) {
      if (current.live() && current.binding.runId === runId && this.stillBound(current))
        return current;
      await this.stop('context-changed');
      throw new DesktopRefusal('SESSION_ENDED');
    }
    if (this.spentRuns.has(runId)) throw new DesktopRefusal('SESSION_ENDED');
    this.spentRuns.add(runId);
    const session = new DesktopSession(this.dependencies.binding(runId), this.dependencies);
    this.session = session;
    const refusal = await session.open();
    if (refusal === undefined) return session;
    // Stopped from outside while opening: its container may still be going.
    await session.ending;
    this.forget(session);
    throw new DesktopRefusal(refusal);
  }

  private async run(
    session: DesktopSession,
    operation: LiveDesktopOperation,
    notes: CallNotes,
  ): Promise<CallResult> {
    this.assertWithinLimits(session, operation);
    const prepared = await prepareDesktopAction(session, operation);
    if (operation.operation === 'screenshot') await this.assertProviderConsent(session);
    notes.risks = this.risksOf(session, operation, prepared);
    const approved = await this.dependencies.approvals.action(
      {
        operation,
        targets: prepared.targets.map(displayTarget),
        risks: notes.risks,
        usage: session.limits.usage(),
      },
      session.signal,
    );
    if (!session.live()) throw new DesktopRefusal('SESSION_ENDED');
    if (!approved) throw new DesktopRefusal('ACTION_REFUSED');
    notes.approved = true;
    // The user may have taken a while: everything that could have changed is asked again.
    this.assertOpenGates();
    if (!this.stillBound(session)) {
      void this.stop('context-changed');
      throw new DesktopRefusal('SESSION_ENDED');
    }
    this.assertWithinLimits(session, operation);
    session.limits.spend(desktopAdmissionKind(operation.operation));
    const observation = await performDesktopAction(session, operation, prepared);
    session.suspect(observation.injection);
    notes.injection = observation.injection;
    this.holdForNewPrompt(session, observation.prompts ?? []);
    return this.deliver(session, observation);
  }

  /** Section 8: a security prompt that appears pauses the session; `failure` asks the user. */
  private holdForNewPrompt(session: DesktopSession, prompts: readonly string[]): void {
    const fresh = prompts.filter((id) => !session.askedPrompts.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) session.askedPrompts.add(id);
    throw new DesktopRefusal('SECURITY_PROMPT');
  }

  private assertWithinLimits(session: DesktopSession, operation: LiveDesktopOperation): void {
    const refusal = session.limits.refusal(desktopAdmissionKind(operation.operation));
    if (refusal === undefined) return;
    if (refusal === 'TIME_LIMIT') void this.stop('time-limit');
    throw new DesktopRefusal(refusal);
  }

  /** Pixels go to a provider the user said yes to, in this session, by name. */
  private async assertProviderConsent(session: DesktopSession): Promise<void> {
    const vision = this.dependencies.vision();
    if (vision === undefined) throw new DesktopRefusal('SCREENSHOT_NOT_SENDABLE');
    if (session.consentedProviders.has(vision.provider)) return;
    const agreed = await this.dependencies.approvals.provider(vision, session.signal);
    if (!session.live()) throw new DesktopRefusal('SESSION_ENDED');
    if (!agreed) throw new DesktopRefusal('CONSENT_REFUSED');
    session.consentedProviders.add(vision.provider);
  }

  private risksOf(
    session: DesktopSession,
    operation: LiveDesktopOperation,
    prepared: PreparedDesktopAction,
  ): readonly DesktopRiskReason[] {
    const reasons = prepared.targets.flatMap((target) =>
      desktopRisks({
        operation: operation.operation,
        target,
        firstTyping: !session.typedInto.has(target.windowId),
        frameAgeMs: session.frameAgeMs(),
        expectedWindow: session.openedByAgent(target.windowId),
        suspicious: session.suspicious,
      }),
    );
    return [...new Set(reasons)];
  }

  private async deliver(
    session: DesktopSession,
    { structured, png }: DesktopObservation,
  ): Promise<CallResult> {
    if (png === undefined) return { structured };
    // Asked again here: the model may have been switched while the picture was taken.
    const vision = this.dependencies.vision();
    if (vision === undefined || !session.consentedProviders.has(vision.provider))
      throw new DesktopRefusal('SCREENSHOT_NOT_SENDABLE');
    const name = `desktop-${session.id}-${session.frame?.id ?? 'frame'}`;
    const fileId = await this.dependencies.upload(png, name, session.signal);
    // Stop is the kill switch: a picture that finished uploading after it is not handed on.
    if (!session.live()) throw new DesktopRefusal('SESSION_ENDED');
    if (fileId === undefined) throw new DesktopRefusal('SCREENSHOT_NOT_SENDABLE');
    return { structured, fileIds: [fileId] };
  }

  /** The code a failed call reports. Anything unexpected ends the session: fail closed. */
  private async failure(error: unknown): Promise<DesktopRefusalCode> {
    const session = this.session;
    // A refusal that ended the session is answered only once its container is gone.
    await session?.ending;
    if (!(error instanceof DesktopRefusal)) {
      if (session === undefined || session.signal.aborted) return 'SESSION_ENDED';
      await this.stop('driver-lost');
      return 'SESSION_FAILED';
    }
    if (error.code === 'CAPTCHA') await this.stop('captcha');
    if (error.code === 'SECURITY_PROMPT' && session?.live() === true) {
      await session.pauseAndAsk();
      // The answer, or a stop while the question was open, may have ended the session.
      await session.ending;
      if (!session.live()) this.forget(session);
    }
    return error.code;
  }

  private receipt(
    operation: DesktopOperation,
    outcome: DesktopReceipt['outcome'],
    startedAt: number,
    notes: CallNotes,
  ): void {
    this.sequence += 1;
    this.dependencies.record({
      sequence: this.sequence,
      operation: operation.operation,
      outcome,
      at: new Date(startedAt).toISOString(),
      durationMs: Math.max(0, this.dependencies.now() - startedAt),
      arguments: desktopReceiptArguments(operation, this.session?.salt ?? this.spareSalt),
      ...notes,
    });
  }

  private output(
    operation: string,
    { structured, fileIds }: CallResult,
    { injection }: CallNotes,
  ): RuntimeToolExecutionOutput {
    const flagged = injection.length > 0;
    return {
      structured: {
        outcome: 'done',
        operation,
        untrusted: true,
        notice: DESKTOP_UNTRUSTED_NOTICE,
        ...structured,
        ...(flagged ? { injectionSuspected: true, injectionCategories: injection } : {}),
        ...(this.session === undefined ? {} : { usage: this.session.limits.usage() }),
      },
      ...(fileIds === undefined ? {} : { fileIds }),
    };
  }

  /** A short code and nothing about the content that caused it. */
  private refused(operation: string, code: DesktopRefusalCode): RuntimeToolExecutionOutput {
    return { structured: { outcome: 'refused', operation, code } };
  }
}
