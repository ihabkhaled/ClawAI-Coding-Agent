import { currentModelSelection, modelSelectionLabel } from './agent-coordinator-prompts';

import type { ChatAttachment } from '../core/chat-attachment';
import type { ExtensionState } from '../core/extension-state';
import type { ModelCatalogEntry, ResolvedModelSelection } from '../core/model-catalog';
import type { AgentWorkflowInput, RequestAdmission } from './agent-coordinator.types';
import type { AgentExecutionPresenter } from './agent-execution-presenter';
import type { AttachmentLease, AttachmentRequestService } from './attachment-request-service';
import type { ChatService } from './chat-service';
import type { ConfigurationService, RuntimeConfiguration } from './configuration-service';
import type { ConversationSessionService } from './conversation-session-service';
import type { SessionControlPort } from './session-control.types';
import type { WorkspaceContextService } from './workspace-context-service';

interface AgentWorkflowDependencies {
  assertAdmission(admission: RequestAdmission): void;
  attachments: AttachmentRequestService;
  captureAdmission(threadId?: string): RequestAdmission;
  chat: ChatService;
  configuration: ConfigurationService;
  context: Pick<WorkspaceContextService, 'collect'>;
  conversations: ConversationSessionService;
  executions: AgentExecutionPresenter;
  state: ExtensionState;
}

export interface QueuedAgentWorkflowInput extends Omit<AgentWorkflowInput, 'admission'> {
  admission: RequestAdmission;
  configuration: RuntimeConfiguration;
  modelLabel: string;
  selection: ResolvedModelSelection;
  session: SessionControlPort;
}

function queuedAgentModelLabel(
  input: AgentWorkflowInput & {
    configuration: RuntimeConfiguration;
    selection: ResolvedModelSelection;
  },
  models: ModelCatalogEntry[],
): string {
  const requestedModelKey =
    input.modelKey ??
    (input.configuration.routingMode === 'MANUAL_MODEL'
      ? input.configuration.selectedModel
      : 'AUTO');
  return modelSelectionLabel(
    models,
    input.selection.routingMode === 'AUTO' ? 'AUTO' : requestedModelKey,
  );
}

export class AgentWorkflowService {
  constructor(private readonly dependencies: AgentWorkflowDependencies) {}

  /**
   * Uploads the request's attachments and hands back the lease.
   *
   * Exposed because the Runtime V2 path drives its own transport and needs the
   * file ids before the run starts, while still owing the same accept-or-roll
   * back. Attachments used to force every request onto the legacy path for
   * want of this; the run start now carries `fileIds`, so a file no longer
   * costs the user the agent.
   */
  async acquireAttachments(
    attachments: ChatAttachment[],
    signal: AbortSignal,
    requestId: string,
  ): Promise<AttachmentLease> {
    return this.dependencies.attachments.acquire(attachments, signal, requestId);
  }

  async snapshot(input: AgentWorkflowInput): Promise<QueuedAgentWorkflowInput> {
    const admission = input.admission ?? this.dependencies.captureAdmission();
    this.dependencies.assertAdmission(admission);
    const configuration = this.dependencies.configuration.read();
    const models = [...this.dependencies.state.snapshot.models];
    const selection = currentModelSelection(configuration, models, input.modelKey);
    const session = await admission.session;
    this.dependencies.assertAdmission(admission);
    // Read now: what was asked about is what the editor held when it was sent.
    const collected =
      input.collected === undefined &&
      (input.contextMode === 'selection' || input.contextMode === 'file')
        ? await this.dependencies.context.collect(input.contextMode, configuration)
        : input.collected;
    this.dependencies.assertAdmission(admission);
    return {
      ...input,
      ...(collected === undefined ? {} : { collected }),
      admission,
      configuration,
      modelLabel: queuedAgentModelLabel({ ...input, configuration, selection }, models),
      selection,
      session,
    };
  }

  async prepare(input: QueuedAgentWorkflowInput, requestId: string): Promise<string> {
    try {
      this.dependencies.assertAdmission(input.admission);
      const sessionId = await this.dependencies.conversations.prepare(
        input.sessionId,
        requestId,
        input.content,
        {
          threadId: input.admission.threadId,
        },
      );
      this.dependencies.assertAdmission(input.admission);
      return sessionId;
    } catch (error: unknown) {
      this.dependencies.conversations.forgetRequest(requestId);
      throw error;
    }
  }

  async runtimeThread(input: QueuedAgentWorkflowInput, requestId: string): Promise<string> {
    const existingThreadId = await this.dependencies.conversations.threadForRequest(requestId);
    if (existingThreadId !== undefined) {
      return existingThreadId;
    }
    const threadId = await this.dependencies.chat.createThread({
      content: input.content,
      routingMode: input.selection.routingMode,
      ...(input.selection.provider === undefined ? {} : { provider: input.selection.provider }),
      ...(input.selection.model === undefined ? {} : { model: input.selection.model }),
    });
    this.dependencies.conversations.recordThread(requestId, threadId);
    return threadId;
  }

  async execute(
    input: QueuedAgentWorkflowInput,
    signal: AbortSignal,
    requestId: string,
  ): Promise<void> {
    this.dependencies.assertAdmission(input.admission);
    signal.throwIfAborted();
    const threadId = await this.dependencies.conversations.threadForRequest(requestId);
    signal.throwIfAborted();
    let attachmentLease: AttachmentLease | undefined;
    try {
      await this.dependencies.executions.execute(
        {
          configuration: input.configuration,
          content: input.content,
          contextMode: input.contextMode,
          ...(input.collected === undefined ? {} : { collected: input.collected }),
          kind: input.kind,
          ...(input.researchMode === undefined ? {} : { researchMode: input.researchMode }),
          selection: { ...input.selection, modelDisplayName: input.modelLabel },
          session: input.session,
          externalOutputRoots: input.admission.externalOutputRoots,
          ...(input.attachments === undefined || input.attachments.length === 0
            ? {}
            : {
                onAccepted: () => {
                  attachmentLease?.accept();
                },
                prepareFileIds: async () => {
                  attachmentLease = await this.dependencies.attachments.acquire(
                    input.attachments ?? [],
                    signal,
                    requestId,
                  );
                  return attachmentLease.fileIds;
                },
              }),
          ...(threadId === undefined ? {} : { threadId }),
        },
        signal,
        requestId,
      );
    } catch (error: unknown) {
      await attachmentLease?.rollback();
      throw error;
    }
  }
}
