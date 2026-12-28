import * as vscode from 'vscode';

import { type RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import { toolActivity } from '../core/tool-activity';

import { offerLimitAction } from './limit-refusal-notice';
import { localizedFailure } from './runtime-failure-wording';
import { type ModelFallbackReason, type RuntimeApprovalPhase } from './runtime-studio.types';
import { LOW_STEPS_SHARE, RUNTIME_PHASE_EVENTS } from './runtime-ui-projection.constants';

import type { OutputLogger } from '../infrastructure/output-logger';
import type { ChatViewProvider } from '../webview/chat-view-provider';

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

function receiptDetail(payload: Record<string, unknown>): string {
  const receipt = payload.receipt;
  if (receipt === null || typeof receipt !== 'object') {
    return '';
  }
  const record = receipt as Record<string, unknown>;
  const duration = typeof record.durationMs === 'number' ? record.durationMs : 0;
  const bytes = typeof record.outputBytes === 'number' ? record.outputBytes : 0;
  return vscode.l10n.t('{0} bytes in {1} ms', bytes, duration);
}

/**
 * What a requested call is about, ready to sit beside the tool's name.
 *
 * Falls back to "Requested" when the arguments name nothing recognisable —
 * which is honest, and better than inventing a subject that looks like a fact.
 */
function requestedDetail(payload: Record<string, unknown>): string {
  const activity = toolActivity(payload.invocation);
  if (activity.subject.length === 0) {
    return vscode.l10n.t('Requested');
  }
  if (activity.additional > 0) {
    return vscode.l10n.t('{0} and {1} more', activity.subject, activity.additional);
  }
  return activity.subject;
}

/**
 * What a finished call did, falling back to the receipt when nothing is known.
 *
 * The receipt answers "did anything come back". The outcome answers what — and
 * for a command that is the exit status, which no byte count can imply.
 */
function completedDetail(payload: Record<string, unknown>): string {
  const outcome = payload.outcome;
  if (typeof outcome === 'object' && outcome !== null) {
    const record = outcome as {
      kind?: unknown;
      label?: unknown;
      value?: unknown;
      reason?: unknown;
    };
    const value = typeof record.value === 'number' ? record.value : 0;
    if (record.kind === 'code') return vscode.l10n.t('exit {0}', value);
    if (record.kind === 'count') {
      // Not routed through l10n: there is no word here to translate. The label
      // is the result key the tool itself used — `services`, `discoveries` —
      // and a translation table would have to grow an entry per tool per
      // language to say nothing a reader could not already read.
      const label = typeof record.label === 'string' ? record.label : '';
      return `${String(value)} ${label}`.trim();
    }
    if (record.kind === 'reason' && typeof record.reason === 'string') return record.reason;
  }
  return receiptDetail(payload);
}

export class RuntimeUiProjector {
  private answer = '';
  private terminal: TerminalKind | undefined;
  private reason: TerminalReason | undefined;
  private settled = false;
  private readonly usage = { input: 0, output: 0 };
  private warnedLowSteps = false;
  private readonly invocations = new Map<string, { label: string; subject: string }>();

  constructor(
    private readonly view: () => ChatViewProvider | null,
    private readonly logger: OutputLogger,
    private readonly requestId: string,
    /** Offers the upgrade or top-up button when a limit ended the run. */
    private readonly offerAction: (code: string) => unknown = offerLimitAction,
  ) {}

  /** The run is blocked on a human, or has just been answered by one. */
  approval(phase: RuntimeApprovalPhase, effect: string): void {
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
      this.terminal = terminal;
      this.reason = readReason(event.payload);
      return;
    }
    if (event.type === 'run.usage') {
      this.projectUsage(event.payload);
      return;
    }
    if (this.projectTool(event)) {
      return;
    }
    if (event.type === 'model.delta') {
      const text = typeof event.payload.text === 'string' ? event.payload.text : '';
      if (text.length === 0) {
        return;
      }
      this.answer += text;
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
      this.activity(vscode.l10n.t('Thinking'), '');
      return;
    }
    if (event.type === 'model.summary' && typeof event.payload.summary === 'string') {
      this.activity(vscode.l10n.t('Summary'), event.payload.summary);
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
      const toolName = readText(event.payload, 'toolName');
      const operation = readText(event.payload, 'operation');
      const label = operation.length === 0 ? toolName : `${toolName} · ${operation}`;
      // The subject is what makes the trail readable. A run of twenty calls
      // that all say "workspace.files · read" tells a user only that something
      // is happening; naming the file tells them what.
      const subject = requestedDetail(event.payload);
      const known = toolActivity(event.payload.invocation).subject.length > 0;
      this.invocations.set(invocationId, { label, subject: known ? subject : '' });
      this.activity(label, subject);
      return true;
    }
    const call = this.invocations.get(invocationId);
    if (call === undefined) {
      return false;
    }
    const { label, subject } = call;
    if (event.type === 'tool.started') {
      this.activity(label, [vscode.l10n.t('Running'), subject].filter(Boolean).join(' · '));
      return true;
    }
    if (event.type === 'tool.completed') {
      const status = readText(event.payload, 'status');
      // What the call did comes first, and the receipt only when there is
      // nothing better. Bytes and milliseconds are what the panel fell back on
      // for every call, and they cannot tell a failing build from a passing one.
      const detail = completedDetail(event.payload);
      this.activity(label, [status, detail, subject].filter(Boolean).join(' · '));
      return true;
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
    return this.answer.length === 0
      ? vscode.l10n.t('The ClawAI run finished without producing an answer.')
      : this.answer;
  }
}
