import * as vscode from 'vscode';

import type { ChatMessage } from '../backend/contracts';

function levelName(level: string): string {
  const names: Readonly<Record<string, string>> = {
    MINIMAL: vscode.l10n.t('Instant'),
    LOW: vscode.l10n.t('Low'),
    MEDIUM: vscode.l10n.t('Medium'),
    HIGH: vscode.l10n.t('High'),
    XHIGH: vscode.l10n.t('Extra high'),
    MAX: vscode.l10n.t('Max'),
  };
  return names[level] ?? level;
}

/** An answer whose model lacks the picked effort level says so under its words. */
export function withEffortNotice(message: ChatMessage): ChatMessage {
  const notice: unknown = message.metadata?.effortNotice;
  if (typeof notice !== 'object' || notice === null) return message;
  const { requested, applied } = notice as { requested?: unknown; applied?: unknown };
  if (typeof requested !== 'string') return message;
  const line =
    typeof applied === 'string'
      ? vscode.l10n.t(
          'The selected model has no {0} effort, so it used {1}.',
          levelName(requested),
          levelName(applied),
        )
      : vscode.l10n.t(
          'The selected model has no {0} effort, so it answered as usual.',
          levelName(requested),
        );
  return { ...message, content: `${message.content}\n\n*${line}*` };
}
