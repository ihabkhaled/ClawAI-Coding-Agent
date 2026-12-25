import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { promptQuestion, promptWorkflowRequest } from './agent-coordinator-prompts';
import { generationConcurrencyKey, type GenerationScheduler } from './generation-scheduler';

import type { CollectedContext } from '../core/context-collector';
import type { ContextMode } from '../core/context-mode';
import type { ChatPromptInput, RequestAdmission } from './agent-coordinator.types';
import type { AgentWorkflowService } from './agent-workflow-service';
import type { PromptExecutionService } from './prompt-execution-service';
import type { WorkflowKind } from './workflow-service';

export class AgentCoordinatorWorkflowActions {
  constructor(
    private readonly captureAdmission: () => RequestAdmission,
    private readonly openChat: () => Promise<string | undefined>,
    private readonly send: (input: ChatPromptInput) => Promise<void>,
    private readonly promptExecutions: PromptExecutionService,
    private readonly agentWorkflows: AgentWorkflowService,
    private readonly generations: GenerationScheduler,
  ) {}

  async ask(contextMode: ContextMode): Promise<void> {
    const content = await promptQuestion();
    if (content === null) return;
    const read = await this.readEditor(contextMode, content);
    if (read === null) return;
    const sessionId = await this.openChat();
    await this.send({
      admission: this.captureAdmission(),
      content,
      contextMode,
      fromCommand: true,
      ...read,
      ...(sessionId === undefined ? {} : { sessionId }),
    });
  }

  async runReadOnly(kind: WorkflowKind, contextMode: ContextMode): Promise<void> {
    const request = await promptWorkflowRequest(kind);
    if (request === null) return;
    const read = await this.readEditor(contextMode, request);
    if (read === null) return;
    await this.promptExecutions.runReadOnly(kind, contextMode, request, undefined, read.collected);
  }

  async runEdit(kind: WorkflowKind, contextMode: ContextMode): Promise<void> {
    const request = await promptWorkflowRequest(kind);
    if (request === null) return;
    const read = await this.readEditor(contextMode, request);
    if (read === null) return;
    if (await this.promptExecutions.runEdit(kind, contextMode, request, read.collected)) return;
    const requestId = randomUUID();
    const queuedInput = await this.agentWorkflows.snapshot({
      content: request,
      contextMode,
      kind,
      ...read,
    });
    const sessionId = await this.agentWorkflows.prepare(queuedInput, requestId);
    this.promptExecutions.announceTurn(requestId, request, queuedInput.modelLabel);
    await this.generations.enqueue(
      requestId,
      'agent',
      request,
      (signal) => this.agentWorkflows.execute(queuedInput, signal, requestId),
      {
        concurrencyKey: generationConcurrencyKey(sessionId, queuedInput.admission.threadId),
        modelLabel: queuedInput.modelLabel,
      },
    );
  }

  /**
   * The selection or open file, read while the editor still has the focus: a chat
   * tab takes it. Null means there was nothing to read and the user was told.
   */
  private async readEditor(
    contextMode: ContextMode,
    request: string,
  ): Promise<{ collected?: CollectedContext } | null> {
    try {
      const collected = await this.promptExecutions.captureEditorContext(contextMode, request);
      return collected === undefined ? {} : { collected };
    } catch (error: unknown) {
      void vscode.window.showWarningMessage(error instanceof Error ? error.message : String(error));
      return null;
    }
  }
}
