import * as vscode from 'vscode';

import { agentsOverviewRows } from '../core/agents-overview';
import { AGENT_OVERVIEW_KIND_ICONS } from '../core/agents-overview.constants';

import type {
  AgentOverviewInput,
  AgentOverviewKind,
  AgentOverviewRow,
  AgentOverviewState,
} from '../core/agents-overview.types';

/** The command every row opens on a click; the list is not useful if nothing in it does anything. */
const OPEN_AGENTS_OVERVIEW_ROW = 'clawAI.openAgentsOverviewRow';

function kindLabel(kind: AgentOverviewKind): string {
  switch (kind) {
    case 'chat':
      return vscode.l10n.t('Chat');
    case 'sub-agent':
      return vscode.l10n.t('Sub-agent');
    case 'background-process':
      return vscode.l10n.t('Background process');
    case 'scheduled-run':
      return vscode.l10n.t('Scheduled run');
  }
}

/** One label per state, across every kind — several kinds share 'running', 'paused' and 'failed'. */
function stateLabel(state: AgentOverviewState): string {
  const labels: Readonly<Record<AgentOverviewState, string>> = {
    idle: vscode.l10n.t('Idle'),
    running: vscode.l10n.t('Running'),
    'awaiting-approval': vscode.l10n.t('Waiting for approval'),
    failed: vscode.l10n.t('Failed'),
    queued: vscode.l10n.t('Queued'),
    paused: vscode.l10n.t('Paused'),
    succeeded: vscode.l10n.t('Succeeded'),
    cancelled: vscode.l10n.t('Cancelled'),
    blocked: vscode.l10n.t('Blocked'),
    exited: vscode.l10n.t('Exited'),
    disposed: vscode.l10n.t('Disposed'),
    scheduled: vscode.l10n.t('Scheduled'),
    exhausted: vscode.l10n.t('Finished'),
  };
  return labels[state];
}

function costLabel(costTokens: number | undefined): string {
  if (costTokens === undefined) return vscode.l10n.t('Cost unknown');
  return vscode.l10n.t('{0} tokens', costTokens);
}

function agentsOverviewItem(row: AgentOverviewRow): vscode.TreeItem {
  const item = new vscode.TreeItem(row.title);
  item.description = `${stateLabel(row.state)} · ${costLabel(row.costTokens)}`;
  item.iconPath = new vscode.ThemeIcon(
    AGENT_OVERVIEW_KIND_ICONS[row.kind],
    row.waitingOnUser ? new vscode.ThemeColor('list.warningForeground') : undefined,
  );
  const tooltipLines = [
    `${kindLabel(row.kind)} · ${stateLabel(row.state)}`,
    row.waitingOnUser ? vscode.l10n.t('Waiting on you') : undefined,
  ].filter((line): line is string => line !== undefined);
  item.tooltip = tooltipLines.join('\n');
  // Not a translated string: `package.json` menu `when` clauses match on this
  // literally, the same way `contextValue` is used everywhere else in the
  // tree views. The actual Stop/Open/Approve commands are wired in a later
  // wave (item 11's `wiringNeeded`); this only carries which ones apply.
  item.contextValue = row.actions.join(' ');
  if (row.actions.includes('open')) {
    item.command = { command: OPEN_AGENTS_OVERVIEW_ROW, title: vscode.l10n.t('Open') };
  }
  return item;
}

/**
 * One list of chats, sub-agents, background processes and scheduled runs,
 * each with its state, cost and whether it is waiting on the user
 * (acceptance criterion 1). Stop, open and approve are not separate commands
 * here yet — see `agentsOverviewItem`'s `contextValue` note — but every row
 * already carries which of them apply.
 */
export function agentsOverviewItems(input: AgentOverviewInput): vscode.TreeItem[] {
  const rows = agentsOverviewRows(input);
  if (rows.length === 0) {
    return [new vscode.TreeItem(vscode.l10n.t('Nothing is running'))];
  }
  return rows.map(agentsOverviewItem);
}
