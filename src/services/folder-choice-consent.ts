import * as vscode from 'vscode';

import type { FolderChoiceKey, NamedFolderChoice } from '../core/folder-choices';

const MAX_SHOWN_CHARACTERS = 80;

/** The slice of the configuration service this needs. */
export interface FolderChoiceSource {
  pendingFolderChoices(): NamedFolderChoice[];
  answerFolderChoices(choices: readonly NamedFolderChoice[], accept: boolean): Promise<void>;
}

/** Text from a settings file on one plain line: it is shown, never followed as a link. */
function plain(value: string): string {
  return value.replace(/\s+/gu, ' ').replaceAll('](', '] (').slice(0, MAX_SHOWN_CHARACTERS);
}

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ');
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function labelOf(key: FolderChoiceKey): string {
  switch (key) {
    case 'effortMode':
      return vscode.l10n.t('run size');
    case 'modelEffort':
      return vscode.l10n.t('model effort');
    case 'routingMode':
      return vscode.l10n.t('routing');
    case 'selectedModel':
      return vscode.l10n.t('model');
    default:
      return vscode.l10n.t('fallback models');
  }
}

/**
 * Asks once before a folder's own settings choose the model or the effort.
 *
 * Both decide what a run costs, and a cloned repository's `.vscode/settings.json`
 * can name them. Until the person says yes to exactly those values in this
 * workspace the configuration keeps using their own. Their answer is kept for
 * those values, so it is asked again only when the folder changes them.
 */
export class FolderChoiceConsent {
  private asking: Promise<void> | undefined;

  constructor(private readonly source: FolderChoiceSource) {}

  /** Call before a run starts. Resolves when there is nothing to ask or the person answered. */
  ensure(): Promise<void> {
    this.asking ??= this.ask().finally(() => {
      this.asking = undefined;
    });
    return this.asking;
  }

  private async ask(): Promise<void> {
    const pending = this.source.pendingFolderChoices();
    if (pending.length === 0) return;
    const named = pending
      .map((choice) => `${labelOf(choice.key)}: ${plain(valueText(choice.value))}`)
      .join('; ');
    const use = vscode.l10n.t('Use this folder’s choices');
    const keep = vscode.l10n.t('Keep my own');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t('This folder’s settings choose {0}. Use them here?', named),
      {
        modal: true,
        detail: vscode.l10n.t(
          'A model or effort chosen by a folder can use more of your plan than your own choice. Your own settings are not changed, and you can pick again at any time.',
        ),
      },
      use,
      keep,
    );
    // Closing the question counts as keeping the person's own choice.
    await this.source.answerFolderChoices(pending, answer === use);
  }
}
