import { AGENT_OVERVIEW_KIND_ORDER } from './agents-overview.constants';

import type {
  AgentOverviewAction,
  AgentOverviewBackgroundProcessInput,
  AgentOverviewChatInput,
  AgentOverviewInput,
  AgentOverviewRow,
  AgentOverviewScheduledRunInput,
  AgentOverviewSubAgentInput,
  ScheduledRunState,
} from './agents-overview.types';

/** States in which a sub-agent is still doing something, so stopping it means something. */
const ACTIVE_SUB_AGENT_STATUSES = new Set(['queued', 'running', 'paused']);

function chatRow(input: AgentOverviewChatInput): AgentOverviewRow {
  const waitingOnUser = input.activity === 'awaiting-approval';
  const actions: AgentOverviewAction[] = ['open'];
  if (waitingOnUser) actions.push('approve');
  if (waitingOnUser || input.activity === 'running') actions.push('stop');
  return {
    id: `chat:${input.sessionId}`,
    kind: 'chat',
    title: input.subject,
    state: input.activity,
    costTokens: undefined,
    waitingOnUser,
    actions,
    updatedAt: input.updatedAt,
  };
}

function subAgentRow(input: AgentOverviewSubAgentInput): AgentOverviewRow {
  const actions: AgentOverviewAction[] = ['open'];
  if (ACTIVE_SUB_AGENT_STATUSES.has(input.status)) actions.push('stop');
  return {
    id: `sub-agent:${input.taskId}`,
    kind: 'sub-agent',
    title: input.goal,
    state: input.status,
    costTokens: input.tokens,
    // The coordinator has no per-task approval concept today; a blocked task
    // is stuck on a failed dependency, not on the user. See item 11's first
    // open question (approve scope depends on item 2, out of scope here).
    waitingOnUser: false,
    actions,
    updatedAt: input.updatedAt,
  };
}

function backgroundProcessRow(input: AgentOverviewBackgroundProcessInput): AgentOverviewRow {
  const actions: AgentOverviewAction[] = ['open'];
  if (input.lifecycle === 'running' || input.lifecycle === 'paused') actions.push('stop');
  return {
    id: `background-process:${input.sessionId}`,
    kind: 'background-process',
    title: input.targetId,
    state: input.lifecycle,
    costTokens: undefined,
    waitingOnUser: false,
    actions,
    updatedAt: input.startedAt,
  };
}

function scheduledRunState(input: AgentOverviewScheduledRunInput): ScheduledRunState {
  return input.maxRuns > 0 && input.runs >= input.maxRuns ? 'exhausted' : 'scheduled';
}

function scheduledRunRow(input: AgentOverviewScheduledRunInput): AgentOverviewRow {
  const state = scheduledRunState(input);
  const actions: AgentOverviewAction[] = ['open'];
  if (state === 'scheduled') actions.push('stop');
  return {
    id: `scheduled-run:${input.id}`,
    kind: 'scheduled-run',
    title: input.label,
    state,
    costTokens: undefined,
    waitingOnUser: false,
    actions,
    updatedAt: input.nextRunAt,
  };
}

function assertUniqueIds(rows: readonly AgentOverviewRow[]): void {
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) {
      throw new Error(`Duplicate agents-overview row id: ${row.id}`);
    }
    seen.add(row.id);
  }
}

/**
 * Worst-first: a row the user must act on beats everything else, then rows
 * are grouped by kind in `AGENT_OVERVIEW_KIND_ORDER`, then most recent first.
 * Acceptance criterion 1 only asks for one list with these four kinds in it
 * and does not say how to order them, so this is a documented default, not
 * an owner decision (item 11's fifth open question).
 */
function byUrgency(left: AgentOverviewRow, right: AgentOverviewRow): number {
  if (left.waitingOnUser !== right.waitingOnUser) return left.waitingOnUser ? -1 : 1;
  const kindOrder =
    AGENT_OVERVIEW_KIND_ORDER.indexOf(left.kind) - AGENT_OVERVIEW_KIND_ORDER.indexOf(right.kind);
  if (kindOrder !== 0) return kindOrder;
  return right.updatedAt - left.updatedAt;
}

/**
 * One list of everything the agent currently has open: chats, sub-agents,
 * background processes and scheduled runs, each reduced to a row with a
 * state, a cost when one is known, whether it is waiting on the user, and
 * the actions the list can offer for it (acceptance criterion 1).
 *
 * Pure and `vscode`-free on purpose: the view layer owns rendering and
 * commands, this module only owns what the row says. Throws on a duplicate
 * id rather than silently dropping a row, because a collision means two
 * sources are describing the same row under different kinds — a wiring bug
 * worth failing loudly on rather than losing a row quietly.
 */
export function agentsOverviewRows(input: AgentOverviewInput): AgentOverviewRow[] {
  const rows = [
    ...input.chats.map(chatRow),
    ...input.subAgents.map(subAgentRow),
    ...input.backgroundProcesses.map(backgroundProcessRow),
    ...input.scheduledRuns.map(scheduledRunRow),
  ];
  assertUniqueIds(rows);
  return [...rows].sort(byUrgency);
}
