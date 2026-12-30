import * as vscode from 'vscode';

import { agentAttentionQueue } from '../../core/agent-attention';

import type { ChatThread } from '../../backend/contracts';
import type { Checkpoint } from '../../core/checkpoint.types';
import type { ExtensionSnapshot } from '../../core/extension-state';
import type { Finding } from '../../core/findings';
import type { PanelPage, PanelPageRow, PanelPageSection } from '../../core/panel-page.types';
import type { InstalledPlugin } from '../../core/plugin-manifest.types';

function updated(thread: ChatThread): Date | undefined {
  return thread.updatedAt === undefined ? undefined : new Date(thread.updatedAt);
}

function threadRow(thread: ChatThread, today: string): PanelPageRow {
  const title = thread.title?.trim();
  const when = updated(thread);
  return {
    title:
      title === undefined || title.length === 0 ? vscode.l10n.t('Untitled conversation') : title,
    value:
      when === undefined
        ? undefined
        : when.toDateString() === today
          ? when.toLocaleTimeString(vscode.env.language, { hour: '2-digit', minute: '2-digit' })
          : when.toLocaleDateString(vscode.env.language),
    open: { command: 'clawAI.openChat', args: [thread.id], leaves: true },
  };
}

export function historyPage(history: readonly ChatThread[], now: Date): PanelPage {
  const today = now.toDateString();
  const open = history.filter((thread) => thread.isArchived !== true);
  const pinned = open.filter((thread) => thread.isPinned === true);
  const rest = open.filter((thread) => thread.isPinned !== true);
  const isToday = (thread: ChatThread): boolean => updated(thread)?.toDateString() === today;
  const section = (heading: string, threads: readonly ChatThread[]): PanelPageSection[] =>
    threads.length === 0
      ? []
      : [{ heading, rows: threads.map((thread) => threadRow(thread, today)) }];
  return {
    title: vscode.l10n.t('History'),
    search: vscode.l10n.t('Search chats'),
    sections: [
      ...section(vscode.l10n.t('Pinned'), pinned),
      ...section(vscode.l10n.t('Today'), rest.filter(isToday)),
      ...section(
        vscode.l10n.t('Earlier'),
        rest.filter((thread) => !isToday(thread)),
      ),
    ],
    note: open.length === 0 ? vscode.l10n.t('No recent conversations') : undefined,
    footer: [
      {
        label: vscode.l10n.t('Archived chats'),
        command: 'clawAI.browseArchivedChats',
        leaves: true,
      },
    ],
  };
}

export function rewindPage(checkpoints: readonly Checkpoint[]): PanelPage {
  const newest = [...checkpoints].sort((a, b) => b.createdAt - a.createdAt);
  return {
    title: vscode.l10n.t('Rewind'),
    sections: [
      {
        rows: newest.map((checkpoint) => ({
          title: checkpoint.label,
          detail: new Date(checkpoint.createdAt).toLocaleString(vscode.env.language),
          value: vscode.l10n.t('{0} files', String(checkpoint.files.length)),
        })),
      },
    ],
    note:
      newest.length === 0
        ? vscode.l10n.t('There are no checkpoints yet.')
        : vscode.l10n.t(
            'Restoring files rewrites the workspace. Restoring chat removes later messages.',
          ),
    footer: [
      {
        label: vscode.l10n.t('Restore…'),
        command: 'clawAI.restoreCheckpoint',
        tone: 'primary',
        leaves: true,
      },
    ],
  };
}

/** The same rows as the Needs you view; a row opens the chat, where the whole card is. */
export function needsYouPage(snapshot: ExtensionSnapshot, now: number): PanelPage {
  const reasons = {
    approval: vscode.l10n.t('Waiting for approval'),
    question: vscode.l10n.t('Waiting for an answer'),
    failed: vscode.l10n.t('Finished badly'),
    queued: vscode.l10n.t('Waiting its turn'),
    slow: vscode.l10n.t('Still going'),
  };
  const rows = agentAttentionQueue(snapshot, now).map((entry) => ({
    title: entry.title,
    detail: reasons[entry.reason],
    mark: entry.reason === 'failed' ? ('bad' as const) : ('warn' as const),
    open: { command: 'clawAI.openChat', leaves: true },
  }));
  return {
    title: vscode.l10n.t('Needs you'),
    sections: [{ rows }],
    note: rows.length === 0 ? vscode.l10n.t('Nothing is waiting for you') : undefined,
  };
}

const SEVERITY_MARKS = {
  critical: 'bad',
  high: 'bad',
  medium: 'warn',
  low: 'info',
  info: 'info',
} as const;

export function findingsPage(findings: readonly Finding[]): PanelPage {
  return {
    title: vscode.l10n.t('Review findings'),
    sections: [
      {
        rows: findings.map((finding) => ({
          title: finding.title,
          detail:
            finding.line === undefined ? finding.path : `${finding.path}:${String(finding.line)}`,
          value: finding.severity,
          mark: SEVERITY_MARKS[finding.severity],
        })),
      },
    ],
    note: findings.length === 0 ? vscode.l10n.t('No findings reported') : undefined,
    footer:
      findings.length === 0
        ? []
        : [
            {
              label: vscode.l10n.t('Clear'),
              command: 'clawAI.clearReviewFindings',
              tone: 'danger',
            },
          ],
  };
}

export function filesPage(artifacts: ExtensionSnapshot['artifacts']): PanelPage {
  return {
    title: vscode.l10n.t('Delivered files'),
    sections: [
      {
        rows: artifacts.map((artifact) => {
          const uri = vscode.Uri.file(artifact.fsPath);
          return {
            title: artifact.path,
            buttons: [
              { label: vscode.l10n.t('Open'), command: 'vscode.open', args: [uri], leaves: true },
              { label: vscode.l10n.t('Show in folder'), command: 'revealFileInOS', args: [uri] },
            ],
          };
        }),
      },
    ],
    note: artifacts.length === 0 ? vscode.l10n.t('No files delivered yet') : undefined,
  };
}

export function pluginsPage(
  plugins: readonly InstalledPlugin[],
  servers: readonly string[],
): PanelPage {
  return {
    title: vscode.l10n.t('Plugins and MCP'),
    sections: [
      {
        heading: vscode.l10n.t('Plugins'),
        rows: plugins.map((plugin) => ({
          title: plugin.id,
          value: plugin.enabled ? vscode.l10n.t('On') : vscode.l10n.t('Off'),
          mark: plugin.enabled ? 'ok' : 'off',
        })),
      },
      { heading: vscode.l10n.t('MCP servers'), rows: servers.map((title) => ({ title })) },
    ],
    footer: [
      { label: vscode.l10n.t('Manage plugins'), command: 'clawAI.managePlugins', leaves: true },
      {
        label: vscode.l10n.t('Browse marketplace'),
        command: 'clawAI.browsePluginMarketplaces',
        tone: 'primary',
        leaves: true,
      },
    ],
  };
}

export function pairPage(): PanelPage {
  return {
    title: vscode.l10n.t('Pair with phone'),
    sections: [],
    note: vscode.l10n.t('Open the ClawAI app and enter the code.'),
    footer: [
      {
        label: vscode.l10n.t('Show pairing code'),
        command: 'clawAI.pairDevice',
        tone: 'primary',
        leaves: true,
      },
    ],
  };
}
