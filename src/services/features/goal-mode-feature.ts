import * as vscode from 'vscode';

import { parseGoalModeInboundMessage } from '../../core/goal-mode-inbound-message';
import {
  goalModeOpenMessage,
  toGoalModeRefusedMessage,
  toGoalModeStatusMessage,
} from '../../core/goal-mode-messages';
import { startGoalModeCommand } from '../goal-mode-command';
import { goalModePorts } from '../goal-mode-host';
import { GoalModeRunner } from '../goal-mode-runner';
import { goalEndText, goalStartProblemText, toGoalModeStatusPayload } from '../goal-mode-wording';
import {
  GOAL_MODE_ACTIVE_KEY,
  GOAL_MODE_EXTRA_ID,
  GOAL_MODE_SIDEBAR_SESSION,
} from '../goal-mode.constants';

import type { GoalModeInboundMessage } from '../../core/goal-mode-inbound-message';
import type { ChatExtraReply } from '../../webview/chat-extras.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { GoalEndReason, GoalModeView } from '../goal-mode-runner.types';

type GoalModeStartMessage = Extract<GoalModeInboundMessage, { type: 'goalModeStart' }>;

/** Why no goal can run here at all, whatever the form says. */
function blockedText(host: FeatureHost): string | undefined {
  if (!vscode.workspace.isTrusted) {
    return vscode.l10n.t('Goal mode needs a trusted workspace.');
  }
  if (host.workspaceScope.snapshot().selectedFolderKey === undefined) {
    return vscode.l10n.t('Open a folder before you start goal mode.');
  }
  if (host.state.snapshot.runtime.protocolSelection.mode !== 'runtime-v2') {
    return vscode.l10n.t(
      'Goal mode needs the agent runtime, which this connection does not offer.',
    );
  }
  const { agentMode, permissionMode } = host.configuration.read();
  if (agentMode === 'PLAN' || permissionMode === 'PLAN') {
    return vscode.l10n.t('Goal mode cannot work in Plan mode. Choose another mode first.');
  }
  return undefined;
}

/** One goal at a time for the window, shown in every open panel so Stop is always in reach. */
class GoalModeFeature implements vscode.Disposable {
  /** The next new conversation panel to load opens on the goal form. */
  private formWanted = false;

  private readonly runner: GoalModeRunner;

  constructor(private readonly host: FeatureHost) {
    this.runner = new GoalModeRunner({
      ...goalModePorts(host),
      publish: (view) => {
        void this.broadcast(view);
      },
    });
  }

  /** A goal does not outlive its window: it held limits and a stop button that are gone. */
  announceReload(): void {
    const { workspaceState } = this.host.context;
    if (workspaceState.get(GOAL_MODE_ACTIVE_KEY) !== true) return;
    void workspaceState.update(GOAL_MODE_ACTIVE_KEY, undefined);
    void vscode.window.showWarningMessage(goalEndText('reload'));
  }

  async openForm(): Promise<string | undefined> {
    this.formWanted = true;
    const sessionId = await this.host.coordinator.openChat();
    if (sessionId === undefined) this.formWanted = false;
    return sessionId;
  }

  async handle(payload: unknown, panel: ChatExtraReply): Promise<void> {
    const message = parseGoalModeInboundMessage(payload);
    if (message === null) {
      await panel.reply(
        toGoalModeRefusedMessage(vscode.l10n.t('The ClawAI view sent an invalid request.')),
      );
      return;
    }
    if (message.type === 'goalModeStop') this.runner.interrupt('stopped');
    else if (message.type === 'goalModeAnswer') this.runner.answer(message.passed, message.note);
    else if (message.type === 'goalModeSync') await this.sync(panel);
    else await this.start(message, panel);
  }

  dispose(): void {
    this.runner.interrupt('reload');
  }

  private async sync(panel: ChatExtraReply): Promise<void> {
    if (this.formWanted && panel.sessionId !== GOAL_MODE_SIDEBAR_SESSION) {
      this.formWanted = false;
      await panel.reply(goalModeOpenMessage);
    }
    const { view } = this.runner;
    if (view !== undefined) await panel.reply(this.message(view));
  }

  private async start(message: GoalModeStartMessage, panel: ChatExtraReply): Promise<void> {
    const blocked = blockedText(this.host);
    if (blocked !== undefined) {
      await panel.reply(toGoalModeRefusedMessage(blocked));
      return;
    }
    // Throws, in the user's language, when the window is not connected.
    const { boundarySignal } = this.host.coordinator.captureAdmission();
    const result = this.runner.start({
      statement: message.statement,
      checks: message.checks,
      limits: {
        turns: message.maxTurns,
        minutes: message.maxMinutes,
        spendUsd: message.maxSpendUsd,
      },
      origin: {
        sessionId: panel.sessionId,
        ...(message.threadId === undefined ? {} : { threadId: message.threadId }),
      },
    });
    if (!result.started) {
      const refusal = goalStartProblemText(result.problem, vscode.env.language);
      await panel.reply(toGoalModeRefusedMessage(refusal));
      return;
    }
    const onBoundary = (): void => {
      this.runner.interrupt('boundary');
    };
    boundarySignal.addEventListener('abort', onBoundary, { once: true });
    void result.finished.then((reason) => {
      boundarySignal.removeEventListener('abort', onBoundary);
      this.ended(reason);
    });
    await this.host.context.workspaceState.update(GOAL_MODE_ACTIVE_KEY, true);
  }

  private ended(reason: GoalEndReason): void {
    // The mark stays when the window is going away, so the next one can say so.
    if (reason === 'reload') return;
    void this.host.context.workspaceState.update(GOAL_MODE_ACTIVE_KEY, undefined);
    if (reason !== 'stopped') void vscode.window.showInformationMessage(goalEndText(reason));
  }

  private message(view: GoalModeView): unknown {
    return toGoalModeStatusMessage(toGoalModeStatusPayload(view, vscode.env.language));
  }

  private async broadcast(view: GoalModeView): Promise<void> {
    try {
      await this.host.chatView.postExtra(GOAL_MODE_EXTRA_ID, this.message(view));
    } catch (error: unknown) {
      this.host.logger.warn('Goal mode could not update the panel.', error);
    }
  }
}

export const registerGoalMode: RegisterFeature = (host) => {
  const feature = new GoalModeFeature(host);
  feature.announceReload();
  return [
    host.chatView.extras.on(GOAL_MODE_EXTRA_ID, (payload, panel) => feature.handle(payload, panel)),
    vscode.commands.registerCommand('clawAI.startGoalMode', () =>
      startGoalModeCommand({ openForm: () => feature.openForm() }),
    ),
    feature,
  ];
};
