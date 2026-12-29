import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { withStudioAppApprovals } from './runtime-app-approvals';
import { RuntimeUiProjector } from './runtime-ui-projection';

import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

export class RuntimeRecoveryLauncher {
  private controller: AbortController | undefined;
  private requestId: string | undefined;

  constructor(
    private readonly state: ExtensionState,
    private readonly studio: VscodeRuntimeStudio,
    private readonly logger: OutputLogger,
    private readonly view: () => ChatViewProvider | null,
  ) {}

  start(): void {
    if (!this.state.snapshot.connected || this.controller !== undefined) return;
    const controller = new AbortController();
    const requestId = `runtime-recovery:${randomUUID()}`;
    const projector = new RuntimeUiProjector(this.view, this.logger, requestId);
    this.controller = controller;
    this.requestId = requestId;
    let cardPosted = false;
    const input: RuntimeStudioInput = {
      prompt: 'runtime recovery',
      threadId: 'runtime recovery',
      requestId,
      signal: controller.signal,
      onEvent: (event) => {
        // A resumed run carries a new requestId and has no chat card of its own.
        const view = this.view();
        if (!cardPosted && view !== null) {
          cardPosted = true;
          // No panel may be open yet: the card and what follows are kept for one.
          view.keepRequest(requestId);
          void view.postCommandTurn(requestId, vscode.l10n.t('Continuing an interrupted run'), '');
        }
        projector.project(event);
      },
      onApproval: (phase, effect, callId) => {
        projector.approval(phase, effect, callId);
      },
      onToolDetail: (invocation, result) => {
        projector.toolDetail(invocation, result);
      },
      onToolDiff: (preview) => {
        projector.toolDiff(preview);
      },
      // A window message, not a panel notice: at startup no panel may be open.
      onToolCallInterrupted: () => {
        void vscode.window.showWarningMessage(
          vscode.l10n.t(
            'A ClawAI tool call was interrupted before its result was recorded. That run will not continue, and the call will not be repeated. Check whether it took effect before you try again.',
          ),
        );
      },
    };
    void withStudioAppApprovals(this.studio, input, (next) => this.studio.recover(next))
      .then(async (recovered) => {
        if (recovered || cardPosted) await this.settle(projector, requestId, controller.signal);
      })
      .catch(async (error: unknown) => {
        if (!controller.signal.aborted) this.logger.error('Runtime startup recovery failed', error);
        // A card on screen must end, or it spins for ever.
        if (cardPosted) await this.settle(projector, requestId, controller.signal);
      })
      .finally(() => {
        if (this.controller === controller) this.controller = undefined;
      });
  }

  private async settle(
    projector: RuntimeUiProjector,
    requestId: string,
    signal: AbortSignal,
  ): Promise<void> {
    if (signal.aborted) await projector.settleStopped(signal);
    else await projector.settle();
    this.view()?.releaseRequest(requestId);
  }

  /** Stops the resumed run when the Stop asked for is its own. */
  cancel(requestId: string): boolean {
    if (this.controller === undefined || requestId !== this.requestId) return false;
    this.controller.abort(new Error('ClawAI run stopped'));
    return true;
  }

  dispose(): void {
    this.controller?.abort(new Error('ClawAI coordinator disposed'));
  }
}
