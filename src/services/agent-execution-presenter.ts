import * as vscode from 'vscode';

import { limitRefusalMessage } from '../backend/limit-refusal-messages';
import { refusalCodeOf } from '../core/limit-refusal';

import type { AgentRunSnapshot } from '../core/agent-run';
import type { ExtensionState } from '../core/extension-state';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { AgentRunService } from './agent-run-service';
import type { AgentRunInput, AgentRunResult } from './agent-run-service.types';

function editResultContent(result: AgentRunResult): string {
  const summary =
    result.status === 'applied'
      ? vscode.l10n.t('Applied: {0}', result.editPlan?.summary ?? '')
      : vscode.l10n.t('Rejected: {0}', result.editPlan?.summary ?? '');
  const error =
    result.commandError === undefined
      ? ''
      : `\n\n${vscode.l10n.t('Command failed: {0}', result.commandError)}`;
  const progress =
    result.commandError === undefined ||
    result.commandsCompleted === undefined ||
    result.commandsTotal === undefined
      ? ''
      : `\n\n${vscode.l10n.t(
          '{0} of {1} commands completed before the failure.',
          result.commandsCompleted,
          result.commandsTotal,
        )}`;
  return `${summary}${error}${progress}`;
}

export class AgentExecutionPresenter {
  constructor(
    private readonly runs: AgentRunService,
    private readonly state: ExtensionState,
    private readonly view: () => ChatViewProvider | null,
    private readonly threadChanged: (threadId: string, requestId: string) => void,
  ) {}

  async execute(
    input: Omit<AgentRunInput, 'signal'>,
    signal: AbortSignal,
    requestId: string,
  ): Promise<void> {
    const result = await this.runLimitAware(input, signal, requestId);
    if (signal.aborted && result.status !== 'applied') {
      signal.throwIfAborted();
    }
    if (!signal.aborted) {
      this.state.update({ contextReceipt: result.context.receipt });
    }
    await this.postRunResult(result, requestId);
  }

  /** A run refused for a limit says so in the run's summary too, in the editor's language. */
  private async runLimitAware(
    input: Omit<AgentRunInput, 'signal'>,
    signal: AbortSignal,
    requestId: string,
  ): Promise<AgentRunResult> {
    try {
      return await this.runForPanel(input, signal, requestId);
    } catch (error: unknown) {
      const summary = limitRefusalMessage(refusalCodeOf(error));
      const run = this.state.snapshot.agentRuns[requestId];
      if (summary !== undefined && run !== undefined && !signal.aborted) {
        this.publishRun({ ...run, summary }, requestId);
      }
      throw error;
    }
  }

  private publishRun(agentRun: AgentRunSnapshot, requestId: string): void {
    this.state.update({
      agentRun,
      agentRuns: { ...this.state.snapshot.agentRuns, [requestId]: agentRun },
    });
  }

  private runForPanel(
    input: Omit<AgentRunInput, 'signal'>,
    signal: AbortSignal,
    requestId: string,
  ): Promise<AgentRunResult> {
    return this.runs.run(
      {
        ...input,
        signal,
      },
      {
        onEvent: (event) => {
          if (!signal.aborted) {
            void this.view()?.postEvent(event, requestId);
          }
        },
        onPhase: (agentRun) => {
          if (!signal.aborted) {
            this.publishRun(agentRun, requestId);
          }
        },
        onThread: (threadId) => {
          if (!signal.aborted) {
            this.threadChanged(threadId, requestId);
          }
        },
      },
    );
  }

  private async postRunResult(result: AgentRunResult, requestId: string): Promise<void> {
    if (result.status === 'planned') {
      await this.view()?.postResult(
        {
          content: result.content,
          ...(result.tokens === undefined ? {} : { tokens: result.tokens }),
        },
        requestId,
      );
      return;
    }
    if (result.editPlan === undefined) {
      await this.view()?.postResult(
        {
          content: vscode.l10n.t('Rejected: no files were changed.'),
        },
        requestId,
      );
      return;
    }
    await this.view()?.postResult(
      {
        content: editResultContent(result),
        editPlan: result.editPlan,
        ...(result.previewId === undefined ? {} : { previewId: result.previewId }),
        ...(result.tokens === undefined ? {} : { tokens: result.tokens }),
        undoAvailable: result.filesApplied === true,
      },
      requestId,
    );
  }
}
