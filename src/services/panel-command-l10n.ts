import * as vscode from 'vscode';

/** What each panel command does, in the editor's language, keyed by its slash name. */
export function panelCommandDescriptions(): Readonly<Record<string, string>> {
  return {
    clear: vscode.l10n.t('Start a new conversation; this one stays in your history'),
    compact: vscode.l10n.t('Summarize a long conversation to free up space'),
    connect: vscode.l10n.t('Open ClawAI and sign in'),
    export: vscode.l10n.t('Save a conversation to a file'),
    model: vscode.l10n.t('Choose the model'),
    plan: vscode.l10n.t('Ask for a plan for this workspace'),
    review: vscode.l10n.t('Review your changes before you push'),
    today: vscode.l10n.t('Show what you did today in this folder'),
    undo: vscode.l10n.t('Undo the last edit the agent made'),
    usage: vscode.l10n.t('Show your plan limits and what you have used'),
  };
}
