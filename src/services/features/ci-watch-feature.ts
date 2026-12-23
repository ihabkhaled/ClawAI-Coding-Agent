import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import { parseCiWatchTarget } from '../../core/ci-watch';
import {
  CI_WATCH_DEFAULT_ATTEMPTS,
  CI_WATCH_DEFAULT_MINUTES,
  CI_WATCH_MAX_ATTEMPTS,
  CI_WATCH_MAX_MINUTES,
  CI_WATCH_MIN_MINUTES,
  CI_WATCH_RUN_RULES,
} from '../../core/ci-watch.constants';
import { nodeTimers } from '../../infrastructure/schedule-store';
import { CiWatchService } from '../ci-watch-service';
import { GhCiWatchSource } from '../ci-watch-source';
import { ciNotReadyText, ciResultText, ciStatusText, ciTargetLabel } from '../ci-watch-wording';
import { userSetting } from '../feature-settings';
import { offerTurnOn } from '../feature-turn-on';

import type { CiWatchTarget } from '../../core/ci-watch.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { TurnOnOffer } from '../feature-turn-on';

const CANCEL_RETRY_MS = 2_000;
const CANCEL_RETRIES = 15;

interface CiWatchLimits {
  readonly attempts: number;
  readonly minutes: number;
}

function userLimits(): CiWatchLimits {
  return {
    attempts: userSetting(
      'ciWatch.maxAttempts',
      z.number().int().min(1).max(CI_WATCH_MAX_ATTEMPTS),
      CI_WATCH_DEFAULT_ATTEMPTS,
    ),
    minutes: userSetting(
      'ciWatch.timeLimitMinutes',
      z.number().int().min(CI_WATCH_MIN_MINUTES).max(CI_WATCH_MAX_MINUTES),
      CI_WATCH_DEFAULT_MINUTES,
    ),
  };
}

/** Lets the palette show "Stop Watching CI" only while a watch is running. */
function setWatchRunning(running: boolean): void {
  void vscode.commands.executeCommand('setContext', 'clawAI.ciWatchRunning', running);
}

function ciWatchTurnOn(): TurnOnOffer {
  return {
    setting: 'ciWatch.enabled',
    message: vscode.l10n.t('Watching CI and fixing failures is off. Turn it on?'),
    detail: vscode.l10n.t(
      'ClawAI watches the checks of the pull request or branch you pick and starts a fix run when one fails. Each fix run is a full agent run and uses your plan allowance. It asks before every push and never merges.',
    ),
  };
}

/** The user's own switch; a repository cannot turn it on. */
function enabled(): boolean {
  return userSetting('ciWatch.enabled', z.boolean(), false);
}

/**
 * "Watch CI and fix": one watch at a time, started by the person for one pull
 * request or branch, shown in a notification and the status bar with a stop.
 */
class CiWatchFeature implements vscode.Disposable {
  private active: AbortController | undefined;
  private readonly source = new GhCiWatchSource();

  constructor(private readonly host: FeatureHost) {}

  dispose(): void {
    this.stop();
  }

  stop(): void {
    this.active?.abort();
  }

  /** The command: asks what to watch, then watches it. */
  async start(): Promise<void> {
    const cwd = await this.admitted();
    if (cwd === undefined) return;
    const text = await vscode.window.showInputBox({
      prompt: vscode.l10n.t('Pull request number or branch name to watch'),
      validateInput: (value) =>
        parseCiWatchTarget(value) === undefined
          ? vscode.l10n.t('Enter a pull request number or a branch name.')
          : undefined,
    });
    const target = text === undefined ? undefined : parseCiWatchTarget(text);
    if (target !== undefined) await this.confirmAndWatch(cwd, target);
  }

  /** "Fix it" on a watched pull request; false leaves it to the single fix run. */
  async takeOver(rootKey: string, number: number): Promise<boolean> {
    if (!enabled() || this.active !== undefined) return false;
    const cwd = this.host.studio.files.workspaceRootUri(rootKey).fsPath;
    if (!this.canFix(cwd)) return false;
    await this.confirmAndWatch(cwd, { kind: 'pull-request', number });
    return true;
  }

  /** The folder to work in, or undefined after telling the person why not. */
  private async admitted(): Promise<string | undefined> {
    if (!enabled() && !(await offerTurnOn(ciWatchTurnOn()))) return undefined;
    if (this.active !== undefined) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('CI is already being watched. Stop that watch first.'),
      );
      return undefined;
    }
    const cwd = this.host.workspaceScope.selectedFolderPath();
    if (cwd !== undefined && this.canFix(cwd)) return cwd;
    void vscode.window.showWarningMessage(ciNotReadyText());
    return undefined;
  }

  /**
   * Runtime V2 only: the older path does not ask the policy per call, so the
   * rules that keep a fix run away from CI files would not apply there.
   */
  private canFix(cwd: string): boolean {
    const { connected, runtime } = this.host.state.snapshot;
    return (
      vscode.workspace.isTrusted &&
      connected &&
      runtime.protocolSelection.mode === 'runtime-v2' &&
      this.host.workspaceScope.selectedFolderPath() === cwd
    );
  }

  private async confirmAndWatch(cwd: string, target: CiWatchTarget): Promise<void> {
    const limits = userLimits();
    const start = vscode.l10n.t('Start watching');
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t('Watch the checks on {0} and fix failures?', ciTargetLabel(target)),
      {
        modal: true,
        detail: vscode.l10n.t(
          'ClawAI starts up to {0} fix runs within {1} minutes. They use your ClawAI allowance. Every push still asks for your approval, and nothing is merged.',
          String(limits.attempts),
          String(limits.minutes),
        ),
      },
      start,
    );
    // Asked again: a second watch can have started while the question was open.
    if (choice !== start || this.active !== undefined) return;
    const controller = new AbortController();
    this.active = controller;
    setWatchRunning(true);
    // Not awaited: the watch can last hours and the command is done.
    void this.watch(cwd, target, limits, controller).catch((error: unknown) => {
      this.host.logger.error('The CI watch failed.', error);
    });
  }

  private async watch(
    cwd: string,
    target: CiWatchTarget,
    limits: CiWatchLimits,
    controller: AbortController,
  ): Promise<void> {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
    item.command = 'clawAI.ciWatch.stop';
    item.tooltip = vscode.l10n.t('Click to stop watching CI');
    try {
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, cancellable: true },
        (progress, token) => {
          token.onCancellationRequested(() => {
            controller.abort();
          });
          const service = new CiWatchService({
            source: this.source,
            timers: nodeTimers,
            canFix: (folder) => this.canFix(folder),
            fix: (prompt, signal) => this.fix(prompt, signal),
            status: (status) => {
              const message = ciStatusText(target, status, limits.attempts);
              item.text = `$(sync~spin) ${message}`;
              item.show();
              progress.report({ message });
            },
          });
          return service.run(
            { cwd, target, maxAttempts: limits.attempts, timeLimitMs: limits.minutes * 60_000 },
            controller.signal,
          );
        },
      );
      if (result.error !== undefined) {
        this.host.logger.warn('The CI watch could not go on.', result.error);
      }
      const message = ciResultText(target, result);
      const calm = result.end === 'passed' || result.end === 'stopped';
      void (calm
        ? vscode.window.showInformationMessage(message)
        : vscode.window.showWarningMessage(message));
    } finally {
      item.dispose();
      this.active = undefined;
      setWatchRunning(false);
    }
  }

  /** One agent run under the extra rules, cancelled for real when the watch stops. */
  private async fix(prompt: string, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const requestId = randomUUID();
    const release = this.host.studio.policy.holdRules(CI_WATCH_RUN_RULES);
    let retry: ReturnType<typeof setInterval> | undefined;
    let tries = 0;
    // Repeated for a moment: a run still being prepared is not in the queue
    // yet, and a single cancel would miss it.
    const cancel = (): void => {
      tries += 1;
      if (tries >= CANCEL_RETRIES) clearInterval(retry);
      this.host.coordinator.cancel(requestId).catch((error: unknown) => {
        this.host.logger.warn('The CI fix run could not be cancelled.', error);
      });
    };
    const stopped = (): void => {
      retry = setInterval(cancel, CANCEL_RETRY_MS);
      cancel();
    };
    signal.addEventListener('abort', stopped, { once: true });
    try {
      await this.host.coordinator.runAgent({ content: prompt, contextMode: 'none', requestId });
    } finally {
      signal.removeEventListener('abort', stopped);
      clearInterval(retry);
      release();
    }
  }
}

export const registerCiWatch: RegisterFeature = (host) => {
  const feature = new CiWatchFeature(host);
  host.studio.pullRequests.monitor.bindTakeover((pr) => feature.takeOver(pr.rootKey, pr.number));
  return [
    feature,
    vscode.commands.registerCommand('clawAI.ciWatch.start', () => feature.start()),
    vscode.commands.registerCommand('clawAI.ciWatch.stop', () => {
      feature.stop();
    }),
  ];
};
