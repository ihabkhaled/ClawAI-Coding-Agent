import * as vscode from 'vscode';

import { appliedEditId } from '../core/applied-edit-id';
import { redactText } from '../core/redaction';
import { type RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import { commandOutput, editDiff } from '../core/tool-detail';
import { hiddenFromDiffs } from '../infrastructure/vscode-private-files';

import { offerLimitAction } from './limit-refusal-notice';
import { RuntimeAnswerPreview } from './runtime-answer-preview';
import { localizedFailure } from './runtime-failure-wording';
import { type ModelFallbackReason, type RuntimeApprovalPhase } from './runtime-studio.types';
import { ToolRows } from './runtime-tool-rows';
import {
  LOW_STEPS_SHARE,
  RUNTIME_EMPTY_TURN_SUMMARY,
  RUNTIME_PHASE_EVENTS,
} from './runtime-ui-projection.constants';

import type { ToolInvocation, ToolResult } from '../core/runtime/runtime-tool-contracts';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { FileTransactionPreview } from './file-transaction-service';

type TerminalKind = 'blocked' | 'completed' | 'failed' | 'cancelled';

interface TerminalReason {
  readonly code: string;
  readonly message: string;
}

// `run.blocked` is here because a refusal is an outcome, not an absence. A tool
// the user denied, or a mode that forbids it, ends the run every bit as
// definitely as a completion — and while this map did not say so, the panel
// reported "The ClawAI run ended without reporting a result" for a run that had
// been stopped exactly as intended.
const TERMINAL_KINDS: Readonly<Record<string, TerminalKind>> = {
  'run.blocked': 'blocked',
  'run.completed': 'completed',
  'run.failed': 'failed',
  // The backend's credit refusal: it ends the run, with the reason to show.
  'run.paused': 'failed',
  'run.cancelled': 'cancelled',
};

function readReason(payload: Record<string, unknown>): TerminalReason | undefined {
  const reason: unknown = payload.reason;
  if (reason === null || typeof reason !== 'object') {
    return undefined;
  }
  const record = reason as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  return code.length === 0 && message.length === 0 ? undefined : { code, message };
}

/** The wording per cause: a plan or credit limit is the account's, not a busy model's. */
function fallbackDetail(from: string, to: string, reason: ModelFallbackReason | undefined): string {
  if (reason === 'provider-retry') {
    return vscode.l10n.t('{0} is temporarily unavailable; trying again shortly', from);
  }
  if (reason === 'provider-paused') {
    return from === to
      ? vscode.l10n.t('{0} keeps failing, so it will not be tried again for a few minutes', from)
      : vscode.l10n.t('{0} keeps failing and is paused for now; continuing on {1}', from, to);
  }
  if (reason === 'credit') {
    return vscode.l10n.t('Credit used up on {0}, continuing on {1}', from, to);
  }
  if (reason === 'plan') {
    return vscode.l10n.t('Plan limit reached on {0}, continuing on {1}', from, to);
  }
  return vscode.l10n.t('{0} is rate limited; continuing on {1}', from, to);
}

function fallbackLabel(reason: ModelFallbackReason | undefined): string {
  if (reason === 'provider-retry') return vscode.l10n.t('Trying again');
  if (reason === 'provider-paused') return vscode.l10n.t('Provider paused');
  return vscode.l10n.t('Switched model');
}

function describe(reason: TerminalReason | undefined): string {
  if (reason === undefined) {
    return vscode.l10n.t('The ClawAI run failed without a reported reason.');
  }
  const localized = localizedFailure(reason.code, reason.message);
  if (localized !== undefined) {
    return localized;
  }
  if (reason.message.length === 0) {
    return vscode.l10n.t('The ClawAI run failed: {0}', reason.code);
  }
  if (reason.code.length === 0) {
    return reason.message;
  }
  return `${reason.message} (${reason.code})`;
}

/**
 * Turns one Runtime V2 run into what the response card shows.
 *
 * The Runtime lane used to project `model.delta` and nothing else. A run that
 * failed, completed or was cancelled told the panel nothing at all, so the card
 * kept its "Reading workspace" placeholder, the run stayed in the deck, and the
 * generation then settled and released the request binding — leaving a card
 * that could never finish. Terminalizing exactly once, and loudly when the
 * stream ends without a terminal event, is what makes that impossible.
 */
function readText(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === 'string' ? value : '';
}

function readCount(record: unknown, key: string): number {
  const value: unknown =
    typeof record === 'object' && record !== null ? (record as Record<string, unknown>)[key] : 0;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export class RuntimeUiProjector {
  private answer = '';
  private terminal: TerminalKind | undefined;
  private reason: TerminalReason | undefined;
  private settled = false;
  private readonly usage = { input: 0, output: 0 };
  private warnedLowSteps = false;
  /** Turns whose text is the answer: their summary only repeats its first line. */
  private readonly answerTurns = new Set<string>();
  /** The answer while it is being written; replaced by the real one. */
  private readonly preview = new RuntimeAnswerPreview(
    (text) => void this.view()?.postEvent({ type: 'ANSWER_PREVIEW', text }, this.requestId),
  );
  /** One row per call, rewritten in place as the call starts, waits and finishes. */
  private readonly rows = new ToolRows(
    (row) => void this.view()?.postEvent({ ...row }, this.requestId),
  );

  constructor(
    private readonly view: () => ChatViewProvider | null,
    private readonly logger: OutputLogger,
    private readonly requestId: string,
    /** Offers the upgrade or top-up button when a limit ended the run. */
    private readonly offerAction: (code: string) => unknown = offerLimitAction,
  ) {}

  /** What a command printed, for its row to unfold. Never part of an event or the journal. */
  toolDetail(invocation: ToolInvocation, result: ToolResult): void {
    const callId = invocation.invocationId;
    if (this.rows.kindOf(callId) !== 'run') return;
    const found = commandOutput(result.structured);
    if (found === undefined) return;
    const output = found.background ? vscode.l10n.t('Started in the background') : found.output;
    void this.view()?.postEvent(
      { type: 'TOOL_DETAIL', callId, output, truncated: found.truncated },
      this.requestId,
    );
  }

  /** What an edit changed, matched back to the row of the call that asked for it. */
  toolDiff(preview: FileTransactionPreview): void {
    const { transaction, prepared } = preview;
    const callId = this.rows.editCall(
      transaction.transactionId,
      prepared.map(({ operation }) => operation.path),
    );
    if (callId === undefined) return;
    const diff = editDiff(prepared, hiddenFromDiffs);
    if (diff === undefined) return;
    // The id is what the row's "Open diff" and "Revert" hand back to the host.
    const change = appliedEditId(preview);
    void this.view()?.postEvent({ type: 'TOOL_DETAIL', callId, change, ...diff }, this.requestId);
  }

  /** The run is blocked on a human, or has just been answered by one. */
  approval(phase: RuntimeApprovalPhase, effect: string, callId?: string): void {
    // The open tool row already says the call is waiting on a person, and it
    // says which call. A phase line beside it says it twice. A rejection has
    // no row to carry it, so it still posts.
    if (phase === 'waiting' && this.rows.waiting(callId)) {
      return;
    }
    if (phase === 'approved' && this.rows.answered(callId, true)) {
      return;
    }
    const label =
      phase === 'waiting'
        ? vscode.l10n.t('Waiting for your approval')
        : phase === 'approved'
          ? vscode.l10n.t('You approved this step')
          : vscode.l10n.t('You rejected this step');
    this.activity(label, effect);
  }

  /** A rate-limited, credit-spent or plan-limited model was replaced; the card says so rather than going quiet. */
  modelFallback(from: string, to: string, reason?: ModelFallbackReason): void {
    this.activity(fallbackLabel(reason), fallbackDetail(from, to, reason));
  }

  project(event: RuntimeEvent): void {
    const terminal = TERMINAL_KINDS[event.type];
    if (terminal !== undefined) {
      this.preview.clear();
      this.terminal = terminal;
      this.reason = readReason(event.payload);
      return;
    }
    if (event.type === 'run.usage') {
      this.projectUsage(event.payload);
      return;
    }
    if (this.preview.take(event)) return;
    if (event.type === 'tool.requested') this.preview.clear();
    if (this.projectTool(event)) {
      return;
    }
    if (event.type === 'model.delta') {
      const text = typeof event.payload.text === 'string' ? event.payload.text : '';
      if (text.length === 0) {
        return;
      }
      this.preview.clear();
      this.answer += text;
      this.answerTurns.add(readText(event.payload, 'turnId'));
      this.logger.info('runtime delta posted', {
        requestId: this.requestId,
        characters: text.length,
      });
      void this.view()?.postEvent({ type: 'CONTENT_DELTA', delta: text }, this.requestId);
      return;
    }
    this.projectNarration(event);
  }

  /**
   * What the panel says between tool calls, which is most of a run.
   *
   * Separate from `project` because these are all one question — "is anything
   * happening, and what" — and because a run that goes quiet between calls is
   * indistinguishable from one that has stalled.
   */
  private projectNarration(event: RuntimeEvent): void {
    if (RUNTIME_PHASE_EVENTS.includes(event.type) && typeof event.payload.phase === 'string') {
      this.activity(event.payload.phase, '');
      return;
    }
    if (event.type === 'run.budget.updated') {
      this.warnLowSteps(event.payload);
      return;
    }
    if (event.type === 'model.turn.started') {
      // No label, so no row: the panel's live line says the model is working.
      void this.view()?.postEvent({ type: 'TOOL_LIVE' }, this.requestId);
      return;
    }
    if (event.type === 'model.summary' && typeof event.payload.summary === 'string') {
      this.note(readText(event.payload, 'turnId'), event.payload.summary);
      return;
    }
    if (event.type === 'run.steering.applied') {
      this.activity(vscode.l10n.t('Your message was taken into account'), '');
      return;
    }
    if (event.type === 'run.steering.rejected') {
      // The reason matters: "too late" and "the run already ended" are
      // different things to a person who just typed something.
      const reason = typeof event.payload.reason === 'string' ? event.payload.reason : '';
      this.activity(vscode.l10n.t('Your message arrived too late'), reason);
    }
  }

  /**
   * The sentence the model wrote before calling a tool, as a plain line between
   * the rows. It carries no `label`, so it is not also drawn as an activity line.
   */
  private note(turnId: string, summary: string): void {
    if (this.answerTurns.has(turnId) || summary === RUNTIME_EMPTY_TURN_SUMMARY) return;
    void this.view()?.postEvent(
      { type: 'TOOL_NOTE', turnId, text: redactText(summary) },
      this.requestId,
    );
  }

  /** Said once, while there is still time to steer the run or ask it to wrap up. */
  private warnLowSteps(payload: Record<string, unknown>): void {
    const used = readCount(payload.usage, 'modelTurns');
    const limit = readCount(payload.limits, 'maxModelTurns');
    const left = limit - used;
    if (this.warnedLowSteps || limit === 0 || left > Math.ceil(limit * LOW_STEPS_SHARE)) return;
    this.warnedLowSteps = true;
    this.activity(vscode.l10n.t('Steps left: {0}', left), '');
  }

  /**
   * The tool trail is the only thing that tells a user the agent is working.
   * Without it the card shows one static line for the whole run, which is
   * indistinguishable from a hang.
   */
  private projectTool(event: RuntimeEvent): boolean {
    const invocationId = readText(event.payload, 'invocationId');
    if (invocationId.length === 0) {
      return false;
    }
    if (event.type === 'tool.requested') {
      // One row per call, keyed by invocationId: the row is created here and
      // rewritten in place on completion, so a call never appears three times.
      this.rows.requested(event.payload);
      return true;
    }
    if (event.type === 'tool.started') {
      // The request row already says the call is running; a second line for the
      // start is noise. Still claimed, so it is not read as narration.
      return this.rows.has(invocationId);
    }
    if (event.type === 'tool.completed') {
      return this.rows.completed(event.payload);
    }
    return false;
  }

  private activity(label: string, description: string): void {
    void this.view()?.postEvent({ type: 'RUNTIME_PHASE', label, description }, this.requestId);
  }

  /** The user pressed Stop: the card says so instead of keeping its last step on screen. */
  async settleStopped(signal: AbortSignal): Promise<void> {
    if (!signal.aborted || this.settled) return;
    this.settled = true;
    this.preview.clear();
    // A stop leaves no call to finish, so any row still running would spin forever.
    this.rows.stopOpen();
    // Not a result: a stopped request has no answer. The card only drops its "working" state.
    await this.view()?.postEvent({ type: 'STOPPED' }, this.requestId);
  }

  /** Each paid model call reports what it used; the card shows the run's running total. */
  private projectUsage(payload: Record<string, unknown>): void {
    const { turnInputTokens: input, turnOutputTokens: output } = payload;
    if (typeof input !== 'number' || typeof output !== 'number') return;
    this.usage.input += input;
    this.usage.output += output;
    const usage = {
      promptTokens: this.usage.input,
      completionTokens: this.usage.output,
      contextTokens: input + output,
    };
    void this.view()?.postEvent({ type: 'USAGE', usage }, this.requestId);
  }

  /** Exactly one terminal envelope per request, whatever the run did. */
  async settle(): Promise<void> {
    if (this.settled) {
      return;
    }
    this.settled = true;
    this.preview.clear();
    // Nothing will complete these rows now, so close them rather than leave them running.
    this.rows.stopOpen();
    this.logger.info('runtime run terminalized', {
      requestId: this.requestId,
      terminal: this.terminal ?? 'absent',
      characters: this.answer.length,
      ...(this.reason === undefined ? {} : { code: this.reason.code }),
    });
    if (this.terminal === 'failed') {
      await this.view()?.postError(describe(this.reason), this.requestId);
      if (this.reason !== undefined) this.offerAction(this.reason.code);
      return;
    }
    if (this.terminal === undefined) {
      await this.view()?.postError(
        vscode.l10n.t('The ClawAI run ended without reporting a result.'),
        this.requestId,
      );
      return;
    }
    await this.view()?.postResult({ content: this.content() }, this.requestId);
  }

  private content(): string {
    if (this.terminal === 'cancelled') {
      return this.answer.length === 0
        ? vscode.l10n.t('The ClawAI run was cancelled.')
        : `${this.answer}\n\n${vscode.l10n.t('The ClawAI run was cancelled.')}`;
    }
    // A refusal is a result the user asked for, so it is reported as one and
    // whatever the agent had already produced is kept.
    if (this.terminal === 'blocked') {
      const blocked = vscode.l10n.t(
        'The ClawAI run stopped because an operation was not permitted.',
      );
      return this.answer.length === 0 ? blocked : `${this.answer}\n\n${blocked}`;
    }
    return this.answer.trim().length === 0
      ? vscode.l10n.t('The ClawAI run finished without producing an answer.')
      : this.answer;
  }
}
