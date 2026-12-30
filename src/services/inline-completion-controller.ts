import * as vscode from 'vscode';
import { z } from 'zod';

import { localDay, usageOn } from '../core/inline-completion-budget';
import { INLINE_DAILY_DEFAULT, INLINE_DAILY_MAXIMUM } from '../core/inline-completion.constants';
import { successorModelKey } from '../core/retired-models';
import { zeroRetentionPosture } from '../core/zero-retention-posture';

import { userSetting } from './feature-settings';
import { InlineCompletionProvider } from './inline-completion-provider';
import {
  INLINE_MODEL_STATE_KEY,
  INLINE_SELECT_MODEL_COMMAND,
  INLINE_TOGGLE_COMMAND,
  INLINE_USAGE_STATE_KEY,
} from './inline-completion.constants';

import type { ExtensionSnapshot } from '../core/extension-state';
import type { ModelCatalogEntry } from '../core/model-catalog';
import type { FeatureHost } from './feature-host.types';
import type { InlineCompletionState } from './inline-completion.types';

const enabledSchema = z.boolean();
const capSchema = z.number().int().min(1).max(INLINE_DAILY_MAXIMUM);

/** A user who keeps prompts local or private only gets models that run on their own machine. */
function usableModels(snapshot: ExtensionSnapshot): ModelCatalogEntry[] {
  const localOnly =
    snapshot.routingMode === 'LOCAL_ONLY' || snapshot.routingMode === 'PRIVACY_FIRST';
  return snapshot.models.filter(
    (model) => model.allowed !== false && (!localOnly || model.isLocal),
  );
}

/**
 * Turns inline completion on and off.
 *
 * The provider exists only in the `on` state, so typing costs nothing in every
 * other one: switched off, untrusted, zero retention, paused or without a model.
 */
export class InlineCompletionController implements vscode.Disposable {
  private readonly subscriptions: { dispose(): void }[] = [];
  private listening: { dispose(): void } | undefined;
  private status: vscode.StatusBarItem | undefined;
  private paused = false;
  private capNoticeDay = '';
  private missingModelNotified = false;

  constructor(private readonly host: FeatureHost) {
    const refresh = (): void => {
      this.refresh();
    };
    this.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('clawAI.inlineCompletion')) this.settingsChanged();
      }),
      vscode.workspace.onDidGrantWorkspaceTrust(refresh),
      { dispose: zeroRetentionPosture.subscribe(refresh) },
    );
    this.refresh();
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
    this.stopListening();
    this.status?.dispose();
    this.status = undefined;
  }

  async selectModel(): Promise<void> {
    const models = usableModels(this.host.state.snapshot);
    if (models.length === 0) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('No model is available for inline completion. Sign in to ClawAI first.'),
      );
      return;
    }
    const current = this.storedModelKey();
    const picked = await vscode.window.showQuickPick(
      models.map((model) => ({
        label: model.key === current ? `$(check) ${model.displayName}` : model.displayName,
        description: model.key,
        modelKey: model.key,
      })),
      {
        title: vscode.l10n.t('Model for inline completion'),
        placeHolder: vscode.l10n.t(
          'Each suggestion is one request on your plan allowance. A small, fast model works best.',
        ),
        matchOnDescription: true,
      },
    );
    if (picked === undefined) return;
    await this.host.context.globalState.update(INLINE_MODEL_STATE_KEY, picked.modelKey);
    this.missingModelNotified = false;
    this.stopListening();
    this.refresh();
    if (this.state() === 'off') this.offerSettings();
  }

  async togglePause(): Promise<void> {
    const state = this.state();
    if (state === 'off') {
      this.offerSettings();
    } else if (state === 'untrusted') {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Inline completion works only in a trusted workspace.'),
      );
    } else if (state === 'zero-retention') {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Inline completion is off while zero data retention is on.'),
      );
    } else if (state === 'no-model') {
      await this.selectModel();
    } else {
      this.paused = !this.paused;
      this.refresh();
    }
  }

  private state(): InlineCompletionState {
    if (!userSetting('inlineCompletion.enabled', enabledSchema, false)) return 'off';
    if (!vscode.workspace.isTrusted) return 'untrusted';
    if (zeroRetentionPosture.active()) return 'zero-retention';
    if (this.storedModelKey() === undefined) return 'no-model';
    return this.paused ? 'paused' : 'on';
  }

  private storedModelKey(): string | undefined {
    const stored = this.host.context.globalState.get<unknown>(INLINE_MODEL_STATE_KEY);
    if (typeof stored !== 'string' || stored.length === 0) return undefined;
    return successorModelKey(stored) ?? stored;
  }

  /** Never falls back to another model: that one may cost more or keep data elsewhere. */
  private modelKey(): string | undefined {
    const { snapshot } = this.host.state;
    if (this.state() !== 'on' || !snapshot.connected || snapshot.models.length === 0) {
      return undefined;
    }
    const key = this.storedModelKey();
    if (usableModels(snapshot).some((model) => model.key === key)) return key;
    if (!this.missingModelNotified) {
      this.missingModelNotified = true;
      this.offerModels(
        vscode.l10n.t('The model chosen for inline completion is not available now.'),
      );
    }
    return undefined;
  }

  private settingsChanged(): void {
    this.refresh();
    if (this.state() === 'no-model') {
      this.offerModels(vscode.l10n.t('Inline completion needs a model before it can start.'));
    }
  }

  private refresh(): void {
    const state = this.state();
    if (state === 'on') this.startListening();
    else this.stopListening();
    this.render(state);
  }

  private startListening(): void {
    if (this.listening !== undefined) return;
    const provider = new InlineCompletionProvider({
      models: this.host.models,
      modelKey: () => this.modelKey(),
      excludes: () => this.host.configuration.read().exclude,
      reserve: () => this.reserve(),
      refused: () => {
        this.refused();
      },
      log: (message) => {
        this.host.logger.warn(message);
      },
    });
    const registration = vscode.languages.registerInlineCompletionItemProvider(
      { scheme: 'file' },
      provider,
    );
    this.listening = {
      dispose: () => {
        registration.dispose();
        provider.dispose();
      },
    };
  }

  private stopListening(): void {
    this.listening?.dispose();
    this.listening = undefined;
  }

  private cap(): number {
    return userSetting('inlineCompletion.maxRequestsPerDay', capSchema, INLINE_DAILY_DEFAULT);
  }

  private used(day: string): number {
    return usageOn(this.host.context.globalState.get<unknown>(INLINE_USAGE_STATE_KEY), day).count;
  }

  /** Counted before the request leaves, so a stopped or failed one still counts. */
  private async reserve(): Promise<boolean> {
    const day = localDay(new Date());
    const count = this.used(day);
    if (count >= this.cap()) {
      this.capReached(day);
      return false;
    }
    await this.host.context.globalState.update(INLINE_USAGE_STATE_KEY, { day, count: count + 1 });
    this.render(this.state());
    return true;
  }

  private capReached(day: string): void {
    this.render(this.state());
    if (this.capNoticeDay === day) return;
    this.capNoticeDay = day;
    this.offerSettings(
      vscode.l10n.t(
        'Inline completion stopped for today: your limit of {0} requests is reached.',
        String(this.cap()),
      ),
    );
  }

  private refused(): void {
    this.paused = true;
    this.refresh();
    void vscode.window.showWarningMessage(
      vscode.l10n.t('Inline completion is paused: your plan or credit limit was reached.'),
    );
  }

  private offerSettings(
    message = vscode.l10n.t('Inline completion is off. Turn it on in your user settings.'),
  ): void {
    const open = vscode.l10n.t('Open settings');
    void vscode.window.showInformationMessage(message, open).then((choice) => {
      if (choice !== open) return;
      void vscode.commands.executeCommand(
        'workbench.action.openSettings',
        'clawAI.inlineCompletion',
      );
    });
  }

  private offerModels(message: string): void {
    const choose = vscode.l10n.t('Choose a model');
    void vscode.window.showInformationMessage(message, choose).then((choice) => {
      if (choice === choose) void vscode.commands.executeCommand(INLINE_SELECT_MODEL_COMMAND);
    });
  }

  private render(state: InlineCompletionState): void {
    if (state === 'off' || state === 'untrusted') {
      this.status?.dispose();
      this.status = undefined;
      return;
    }
    this.status ??= this.createStatus();
    const used = this.used(localDay(new Date()));
    const cap = this.cap();
    const icon = state === 'on' && used < cap ? '$(sparkle)' : '$(debug-pause)';
    this.status.text = `${icon} ${this.label(state, used >= cap)}`;
    this.status.tooltip = [
      vscode.l10n.t(
        'Inline completion (experimental): {0} of {1} requests used today.',
        String(used),
        String(cap),
      ),
      vscode.l10n.t(
        'Every request uses your plan allowance and can be slow. Select to pause or resume.',
      ),
    ].join('\n');
    this.status.show();
  }

  private createStatus(): vscode.StatusBarItem {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 89);
    item.name = vscode.l10n.t('ClawAI inline completion');
    item.command = INLINE_TOGGLE_COMMAND;
    return item;
  }

  private label(state: InlineCompletionState, capped: boolean): string {
    if (state === 'zero-retention') return vscode.l10n.t('Tab: off, zero retention');
    if (state === 'no-model') return vscode.l10n.t('Tab: choose a model');
    if (state === 'paused') return vscode.l10n.t('Tab: paused');
    return capped ? vscode.l10n.t('Tab: daily limit reached') : vscode.l10n.t('Tab: on');
  }
}
