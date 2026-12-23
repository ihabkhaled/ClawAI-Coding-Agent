import { randomBytes } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import { debugTag } from '../../core/debug-probes';
import { DEBUG_TAG_PATTERN } from '../../core/debug-probes.constants';
import { VscodeTerminalTracker } from '../../infrastructure/vscode-terminal-capture';
import { withFailureNotice } from '../command-failure-notice';
import { removeProbes, scanForProbes } from '../debug-mode-files';
import { askForBug, askForEvidence } from '../debug-mode-input';
import {
  announceDebugNotice,
  debugStatusText,
  pickDebugAction,
  showProbeLines,
} from '../debug-mode-notices';
import { DebugModeSession } from '../debug-mode-session';
import { DEBUG_MODE_RECORD_KEY } from '../debug-mode.constants';
import { goalModePorts } from '../goal-mode-host';

import type { DebugAction, DebugModePorts, DebugModeView } from '../debug-mode.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { GoalConversation } from '../goal-mode-runner.types';

const recordSchema = z
  .object({ tag: z.string().regex(DEBUG_TAG_PATTERN), startedAt: z.number().nonnegative() })
  .strict();

/** Why debug mode cannot run here at all. */
function blockedText(host: FeatureHost): string | undefined {
  if (!vscode.workspace.isTrusted) {
    return vscode.l10n.t('Debug mode needs a trusted workspace.');
  }
  if (host.workspaceScope.snapshot().selectedFolderKey === undefined) {
    return vscode.l10n.t('Open a folder before you start debug mode.');
  }
  if (host.state.snapshot.runtime.protocolSelection.mode !== 'runtime-v2') {
    return vscode.l10n.t(
      'Debug mode needs the agent runtime, which this connection does not offer.',
    );
  }
  const { agentMode, permissionMode } = host.configuration.read();
  if (agentMode === 'PLAN' || permissionMode === 'PLAN') {
    return vscode.l10n.t('Debug mode cannot work in Plan mode. Choose another mode first.');
  }
  return undefined;
}

class DebugModeFeature implements vscode.Disposable {
  private readonly session: DebugModeSession;
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  /** Listens to terminals only while a session is open. */
  private terminals: VscodeTerminalTracker | undefined;

  constructor(private readonly host: FeatureHost) {
    this.status.command = 'clawAI.debugModeActions';
    this.session = new DebugModeSession(this.ports());
  }

  async start(): Promise<void> {
    const blocked =
      this.session.view === undefined
        ? blockedText(this.host)
        : vscode.l10n.t('Debug mode is already running.');
    if (blocked !== undefined) {
      await vscode.window.showWarningMessage(blocked);
      return;
    }
    const input = await askForBug();
    if (input === undefined) return;
    // Throws, in the user's language, when the window is not connected.
    const { boundarySignal } = this.host.coordinator.captureAdmission();
    const onBoundary = (): void => {
      this.session.stop();
    };
    boundarySignal.addEventListener('abort', onBoundary, { once: true });
    const record = { tag: debugTag(randomBytes(6).toString('hex')), startedAt: Date.now() };
    try {
      await this.session.start({ ...input, record });
    } finally {
      boundarySignal.removeEventListener('abort', onBoundary);
    }
  }

  async openActions(): Promise<void> {
    const { view } = this.session;
    if (view === undefined) {
      await vscode.window.showInformationMessage(vscode.l10n.t('Debug mode is not running.'));
      return;
    }
    const action = await pickDebugAction(view);
    if (action !== undefined) await this.act(action);
  }

  /** A session cut off by a reload or a crash: its lines are looked for before anything else. */
  async resume(): Promise<void> {
    const { workspaceState } = this.host.context;
    const stored = workspaceState.get<unknown>(DEBUG_MODE_RECORD_KEY);
    if (stored === undefined || !vscode.workspace.isTrusted) return;
    const record = recordSchema.safeParse(stored);
    if (record.success) await this.session.resume(record.data);
    else await workspaceState.update(DEBUG_MODE_RECORD_KEY, undefined);
  }

  dispose(): void {
    this.session.dispose();
    this.terminals?.dispose();
    this.status.dispose();
  }

  private async act(action: DebugAction): Promise<void> {
    if (action === 'stop') this.session.stop();
    else if (action === 'keep') await this.session.keep();
    else if (action === 'recheck') await this.session.recheck();
    else if (action === 'remove') await this.session.remove();
    else if (action === 'show') await showProbeLines(this.session.view?.files ?? []);
    else await this.reproduced();
  }

  private async reproduced(): Promise<void> {
    const { view } = this.session;
    if (view === undefined) return;
    const evidence = await askForEvidence(this.terminals, view.tag);
    if (evidence === undefined) return;
    await this.session.reproduced(evidence === 'none' ? undefined : evidence);
  }

  private show(view: DebugModeView | undefined): void {
    if (view === undefined) {
      this.terminals?.dispose();
      this.terminals = undefined;
      this.status.hide();
      return;
    }
    this.terminals ??= new VscodeTerminalTracker();
    this.status.text = `$(debug) ${debugStatusText(view)}`;
    this.status.show();
  }

  /** The panel may have been closed while the user reproduced the bug. */
  private async heldConversation(conversation: GoalConversation): Promise<GoalConversation> {
    const { threadId } = conversation;
    if (this.host.chatView.holdsThread(threadId)) return conversation;
    const sessionId = await this.host.coordinator.openChat(threadId);
    return sessionId === undefined ? conversation : { sessionId, threadId };
  }

  private ports(): DebugModePorts {
    const { host } = this;
    // The same ordinary agent run, in one conversation, that goal mode uses for a turn.
    const turns = goalModePorts(host);
    return {
      openConversation: async (description) => {
        const sessionId = await host.coordinator.openChat();
        if (sessionId === undefined) {
          throw new Error(vscode.l10n.t('ClawAI could not open a conversation.'));
        }
        return turns.openConversation(description, { sessionId });
      },
      runTurn: async (prompt, conversation, signal) => {
        const held = await this.heldConversation(conversation);
        return turns.runTurn(prompt, held, signal);
      },
      scan: (record) => scanForProbes(host, record),
      remove: (record, files) => removeProbes(host, record, files),
      save: async (record) => {
        await host.context.workspaceState.update(DEBUG_MODE_RECORD_KEY, record);
      },
      changed: (view) => {
        this.show(view);
      },
      notify: (notice) => {
        void withFailureNotice(async () => {
          const action = await announceDebugNotice(notice);
          // A notice can stay open for hours; its button must not act on a later session.
          const current = notice.kind !== 'clean' && notice.view.tag === this.session.view?.tag;
          if (action !== undefined && current) await this.act(action);
        });
      },
      failed: (error) => {
        host.logger.warn('Debug mode could not finish a step.', error);
      },
    };
  }
}

export const registerDebugMode: RegisterFeature = (host) => {
  const feature = new DebugModeFeature(host);
  void withFailureNotice(() => feature.resume());
  return [
    vscode.commands.registerCommand('clawAI.startDebugMode', () =>
      withFailureNotice(() => feature.start()),
    ),
    vscode.commands.registerCommand('clawAI.debugModeActions', () =>
      withFailureNotice(() => feature.openActions()),
    ),
    feature,
  ];
};
