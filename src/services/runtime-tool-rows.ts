import * as vscode from 'vscode';

import { describeRow } from '../core/tool-row';

import { TOOL_ROW_SLOW_MS } from './runtime-tool-rows.constants';

import type { ToolKind } from '../core/tool-row.types';

/** Where one row is in its life. The panel renders a spinner on `running`. */
export type ToolRowState = 'running' | 'waiting' | 'done' | 'failed' | 'stopped';

/**
 * One line of the timeline: what a call is about, and how it ended.
 *
 * Deliberately no `label`: `chat.js`'s `appendStreamActivity` keys off it, and
 * a row that also carried one would be shown twice — once as a row, once as
 * the prose line it replaces.
 */
export interface ToolRowMessage {
  readonly type: 'TOOL_ROW';
  readonly callId: string;
  readonly group: ToolKind;
  readonly verb: string;
  readonly subject: string;
  readonly title: string;
  readonly state: ToolRowState;
  readonly meta: string;
  readonly reason: string;
}

/**
 * The verbs, per kind and per tense.
 *
 * Localised here rather than in the panel because `media/` scripts are plain
 * JS with no access to the translation bundle, and because the same verb is
 * reused by the answer summary later.
 */
const verbs: Record<ToolKind, [() => string, () => string]> = {
  read: [() => vscode.l10n.t('Reading'), () => vscode.l10n.t('Read')],
  search: [() => vscode.l10n.t('Searching'), () => vscode.l10n.t('Searched for')],
  list: [() => vscode.l10n.t('Listing'), () => vscode.l10n.t('Listed')],
  edit: [() => vscode.l10n.t('Editing'), () => vscode.l10n.t('Edited')],
  create: [() => vscode.l10n.t('Creating'), () => vscode.l10n.t('Created')],
  delete: [() => vscode.l10n.t('Deleting'), () => vscode.l10n.t('Deleted')],
  rename: [() => vscode.l10n.t('Renaming'), () => vscode.l10n.t('Renamed')],
  run: [() => vscode.l10n.t('Running'), () => vscode.l10n.t('Ran')],
  web: [() => vscode.l10n.t('Fetching'), () => vscode.l10n.t('Fetched')],
  browser: [() => vscode.l10n.t('Browsing'), () => vscode.l10n.t('Browsed')],
  git: [() => vscode.l10n.t('Checking git'), () => vscode.l10n.t('Checked git')],
  agent: [() => vscode.l10n.t('Delegating'), () => vscode.l10n.t('Delegated')],
  other: [() => vscode.l10n.t('Using'), () => vscode.l10n.t('Used')],
};

function verbFor(kind: ToolKind, running: boolean): string {
  const pair = verbs[kind];
  return running ? pair[0]() : pair[1]();
}

/** What a call was asked to do, kept so the row can be completed later. */
interface OpenRow {
  readonly invocation: Record<string, unknown>;
  readonly args: unknown;
  readonly startedAt: number;
}

interface KnownCall {
  readonly kind: ToolKind;
  readonly transactionId: string | undefined;
  readonly paths: readonly string[];
}

/** The files a change call named, in either of the two shapes it may take. */
function declaredEdit(args: unknown): Omit<KnownCall, 'kind'> {
  const outer = record(args);
  const transaction = outer.transaction === undefined ? outer : record(outer.transaction);
  const operations = Array.isArray(transaction.operations) ? transaction.operations : [transaction];
  const id = text(transaction, 'transactionId');
  return {
    transactionId: id.length > 0 ? id : undefined,
    paths: operations.map((entry) => text(record(entry), 'path')).filter((path) => path.length > 0),
  };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function text(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === 'string' ? value : '';
}

/**
 * The timeline's rows, one per tool call, each updated in place.
 *
 * A row is posted on `tool.requested` and updated on `tool.completed` under
 * the same `callId`, so the panel rewrites one line rather than appending
 * three. `tool.started` posts nothing: a run that is running is already said by
 * the row the request just created.
 *
 * Kept out of the projector so that file stays about the run's ending; the
 * rows are about the run's middle and are tested on their own.
 */
export class ToolRows {
  private readonly open = new Map<string, OpenRow>();
  /** Kept after a call ends: its output or diff can arrive on either side of that. */
  private readonly calls = new Map<string, KnownCall>();

  constructor(private readonly post: (row: ToolRowMessage) => void) {}

  /** A call was asked for: a new row, running. */
  requested(payload: Record<string, unknown>): void {
    const callId = text(payload, 'invocationId');
    if (callId.length === 0) return;
    const invocation = record(payload.invocation);
    const toolName = firstText(payload, invocation, 'toolName');
    const operation = firstText(payload, invocation, 'operation');
    const args = invocation.arguments;
    this.open.set(callId, { invocation, args, startedAt: Date.now() });
    const row = describeRow(toolName, operation, args);
    this.calls.set(callId, { kind: row.kind, ...declaredEdit(args) });
    this.post({
      type: 'TOOL_ROW',
      callId,
      group: row.kind,
      verb: verbFor(row.kind, true),
      subject: row.subject,
      title: row.title,
      state: 'running',
      meta: metaOf({ more: row.more, range: row.range }),
      reason: '',
    });
  }

  /**
   * A call finished: the row that was open is rewritten, or nothing happens.
   *
   * `false` for an id this class never saw requested — a replay after a panel
   * reload, or a stream that started mid-run — so the caller can leave the
   * event to someone else and no orphan row is invented.
   */
  completed(payload: Record<string, unknown>): boolean {
    const callId = text(payload, 'invocationId');
    const open = this.open.get(callId);
    if (open === undefined) return false;
    this.open.delete(callId);
    const outcome = record(payload.outcome);
    const receipt = record(payload.receipt);
    const status = text(payload, 'status');
    const exit =
      outcome.kind === 'code' && typeof outcome.value === 'number' ? outcome.value : undefined;
    const state = stateOf(status, exit);
    const failed = state === 'failed';
    const toolName = firstText(payload, open.invocation, 'toolName');
    const operation = firstText(payload, open.invocation, 'operation');
    const row = describeRow(toolName, operation, open.args);
    const duration = typeof receipt.durationMs === 'number' ? receipt.durationMs : 0;
    const count = outcome.kind === 'count' ? countOf(outcome) : undefined;
    const countLabel = outcome.kind === 'count' ? text(outcome, 'label') : '';
    this.post({
      type: 'TOOL_ROW',
      callId,
      group: row.kind,
      verb: verbFor(row.kind, !succeededOrRan(state, exit)),
      subject: row.subject,
      title: row.title,
      state,
      // Counted for every kind: `metaOf` decides which of the three it shows.
      meta: metaOf({
        more: row.more,
        range: row.range,
        exit,
        durationMs: duration,
        kind: row.kind,
        ...(count === undefined ? {} : { count }),
        ...(countLabel.length === 0 ? {} : { countLabel }),
      }),
      reason: failed ? failureReason(payload, outcome) : '',
    });
    return true;
  }

  /**
   * That call is blocked on the user's approval. Matched by id: with parallel
   * calls the newest row need not be the one that asked.
   *
   * Returns whether its row was open: a run waiting on a dialog must not also
   * get the prose line, or the same fact is said twice in two different shapes.
   */
  waiting(callId: string | undefined): boolean {
    const open = callId === undefined ? undefined : this.open.get(callId);
    if (callId === undefined || open === undefined) return false;
    this.repost(callId, open, 'waiting', vscode.l10n.t('Waiting for your approval'));
    return true;
  }

  /** The answer arrived for that call: its row is running again, or failed. */
  answered(callId: string | undefined, approved: boolean): boolean {
    const open = callId === undefined ? undefined : this.open.get(callId);
    if (callId === undefined || open === undefined) return false;
    // A rejection ends the call: the row stays where it is, marked failed, and
    // the rejection itself is still said in words by the projector.
    this.repost(callId, open, approved ? 'running' : 'failed', '');
    return true;
  }

  /** What kind of row this call got; `undefined` for a call that has none. */
  kindOf(callId: string): ToolKind | undefined {
    return this.calls.get(callId)?.kind;
  }

  /**
   * The newest call that asked for this change. The id alone is not enough: the
   * model chooses it, so the paths have to be ones that call named. A reviewer
   * may have dropped some, never added one.
   */
  editCall(transactionId: string, paths: readonly string[]): string | undefined {
    if (paths.length === 0) return undefined;
    const matches = [...this.calls].filter(
      ([, call]) =>
        (call.transactionId === undefined || call.transactionId === transactionId) &&
        paths.every((path) => call.paths.includes(path)),
    );
    return matches.at(-1)?.[0];
  }

  /** Whether a row is still open for this call. */
  has(callId: string): boolean {
    return this.open.has(callId);
  }

  /** The run was stopped: no row is left spinning. */
  stopOpen(): void {
    for (const [callId, open] of this.open) {
      this.repost(callId, open, 'stopped', '');
    }
    this.open.clear();
  }

  private repost(callId: string, open: OpenRow, state: ToolRowState, reason: string): void {
    const toolName = firstText({}, open.invocation, 'toolName');
    const operation = firstText({}, open.invocation, 'operation');
    const row = describeRow(toolName, operation, open.args);
    this.post({
      type: 'TOOL_ROW',
      callId,
      group: row.kind,
      // Only a row that is done takes the past tense, and none reposted here is.
      verb: verbFor(row.kind, true),
      subject: row.subject,
      title: row.title,
      state,
      meta: metaOf({ more: row.more, range: row.range }),
      reason,
    });
  }
}

function firstText(
  payload: Record<string, unknown>,
  invocation: Record<string, unknown>,
  key: string,
): string {
  const fromInvocation = text(invocation, key);
  return fromInvocation.length > 0 ? fromInvocation : text(payload, key);
}

/** Whether a completed call is a success, a failure or a stop. */
function stateOf(status: string, exit: number | undefined): ToolRowState {
  if (status === 'cancelled') return 'stopped';
  if (status === 'failed' || status === 'denied' || status === 'timed-out') return 'failed';
  if (exit !== undefined && exit !== 0) return 'failed';
  return 'done';
}

/**
 * Whether the past tense is true. "Deleted" would claim a call that never
 * worked; a non-zero exit keeps it, because the command did run.
 */
function succeededOrRan(state: ToolRowState, exit: number | undefined): boolean {
  return state === 'done' || (state === 'failed' && exit !== undefined && exit !== 0);
}

/** How many things a count outcome counted, when it said. */
function countOf(outcome: Record<string, unknown>): number | undefined {
  return typeof outcome.value === 'number' && Number.isFinite(outcome.value)
    ? outcome.value
    : undefined;
}

/** What ended the call, in the call's own words when it has any. */
function failureReason(payload: Record<string, unknown>, outcome: Record<string, unknown>): string {
  const given = text(outcome, 'reason');
  if (given.length > 0) return given;
  const status = text(payload, 'status');
  if (status === 'denied') return vscode.l10n.t('Denied');
  if (status === 'timed-out') return vscode.l10n.t('Timed out');
  return vscode.l10n.t('Failed');
}

/**
 * The small grey facts beside a row: how many, how long, how it exited.
 *
 * Joined rather than concatenated so a row with nothing to say has no
 * trailing separator. Bytes are never shown: they are the number the old
 * trail showed for everything and they cannot tell a failure from a success.
 */
interface MetaFacts {
  readonly more: number;
  readonly range: string;
  /** The counted result, when there is one; `undefined` for every other kind. */
  readonly count?: number | undefined;
  readonly countLabel?: string | undefined;
  /** A non-zero exit status, which is the only exit worth showing. */
  readonly exit?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly kind?: ToolKind;
}

function metaOf(facts: MetaFacts): string {
  const parts: string[] = [];
  if (facts.range.length > 0) parts.push(vscode.l10n.t('lines {0}', facts.range));
  if (facts.more > 0) parts.push(vscode.l10n.t('{0} more', facts.more));
  if (facts.count !== undefined) {
    // `items` for a listing, `matches` for a search: one word per group, and
    // the tool's own label when it gave one, so `services` reads as `3 services`.
    const label = facts.countLabel ?? '';
    if (label.length > 0) parts.push(`${String(facts.count)} ${label}`);
    else if (facts.kind === 'search') parts.push(vscode.l10n.t('{0} matches', facts.count));
    else parts.push(vscode.l10n.t('{0} items', facts.count));
  }
  if (facts.exit !== undefined && facts.exit !== 0) {
    parts.push(vscode.l10n.t('exit {0}', facts.exit));
  }
  const duration = facts.durationMs ?? 0;
  if (duration >= TOOL_ROW_SLOW_MS) parts.push(vscode.l10n.t('{0}s', Math.round(duration / 1000)));
  return parts.join(' · ');
}
