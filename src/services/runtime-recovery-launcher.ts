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
    const input: RuntimeStudioInput = {
      prompt: 'runtime recovery',
      threadId: 'runtime recovery',
      requestId,
      signal: controller.signal,
      onEvent: (event) => {
        projector.project(event);
      },
      onApproval: (phase, effect) => {
        projector.approval(phase, effect);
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
        if (recovered) await projector.settle();
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) this.logger.error('Runtime startup recovery failed', error);
      })
      .finally(() => {
        if (this.controller === controller) this.controller = undefined;
      });
  }

  dispose(): void {
    this.controller?.abort(new Error('ClawAI coordinator disposed'));
  }
}
