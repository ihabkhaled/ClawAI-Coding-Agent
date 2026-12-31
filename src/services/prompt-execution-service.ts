import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { totalAttachmentBytes } from '../core/chat-attachment';
import { compareJudgeReference } from '../core/compare-judge-choice';

import {
  contextualPrompt,
  currentModelSelection,
  formatCompareResponse,
  modelSelectionLabel,
} from './agent-coordinator-prompts';
import { withAnswerText } from './answer-text';
import { offerChatFile } from './chat-file-offer';
import { runCompare } from './compare-stream-collector';
import { generationConcurrencyKey } from './generation-scheduler';
import { enqueueRuntimeChat, planRuntimeChat } from './runtime-chat';
import { buildAgentEditPrompt, buildAnalysisPrompt } from './workflow-service';
import { refuseCompareUnderZeroRetention } from './zero-retention-compare-guard';

import type { BackendClient } from '../backend/backend-client';
import type { CollectedContext } from '../core/context-collector';
import type { ExtensionState } from '../core/extension-state';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { ChatPromptInput, CompareInput, RequestAdmission } from './agent-coordinator.types';
import type { AttachmentRequestService } from './attachment-request-service';
import type { ChatService } from './chat-service';
import type { ConfigurationService } from './configuration-service';
import type { ConversationSessionService } from './conversation-session-service';
import type { GenerationScheduler } from './generation-scheduler';
import type { RuntimeChatCandidate, RuntimeChatPort, RuntimeChatTurn } from './runtime-chat.types';
import type { SessionControlPort } from './session-control.types';
import type { WorkflowKind } from './workflow-service';

interface PromptExecutionDependencies {
  activateThread(threadId: string, requestId: string): void;
  assertAdmission(admission: RequestAdmission): void;
  /** Runs first when the person sends a message: what must be settled before a run reads the settings. */
  beforeSend?(): Promise<void>;
  attachments: AttachmentRequestService;
  backend(): BackendClient;
  captureAdmission(threadId?: string): RequestAdmission;
  chat: ChatService;
  collect(
    mode: ChatPromptInput['contextMode'],
    configuration: ReturnType<ConfigurationService['read']>,
    session: SessionControlPort,
    promptText: string,
    signal?: AbortSignal,
  ): Promise<CollectedContext>;
  configuration: ConfigurationService;
  conversations: ConversationSessionService;
  generations: GenerationScheduler;
  projectRules(request?: string): Promise<string>;
  /** The instructions a slash command stands for; any other message comes back unchanged. */
  expandSkill?(content: string): Promise<string>;
  /** Absent, every turn takes the older path. */
  runtimeChat?: RuntimeChatPort;
  state: ExtensionState;
  view(): ChatViewProvider | null;
}

export class PromptExecutionService {
  constructor(private readonly dependencies: PromptExecutionDependencies) {}

  private readonly offerFile = (threadId: string): void => {
    void offerChatFile(() => this.dependencies.backend(), threadId);
  };

  async send(input: ChatPromptInput): Promise<void> {
    await this.dependencies.beforeSend?.();
    const { admission, session } = await this.admit(input.admission);
    const configuration = this.dependencies.configuration.read();
    const modelCatalog = [...this.dependencies.state.snapshot.models];
    const selection = currentModelSelection(configuration, modelCatalog, input.modelKey);
    const requestId = input.requestId ?? randomUUID();
    // What is sent; the queue entry, the title and `clientIntent` keep what was typed. Read before the
    // conversation is held, so a command that cannot be read leaves nothing to release.
    const sent = await this.expanded(input.content);
    const sessionId = await this.prepareConversation(
      admission,
      input.sessionId,
      requestId,
      input.content,
    );
    const requestedModelKey =
      input.modelKey ??
      (configuration.routingMode === 'MANUAL_MODEL' ? configuration.selectedModel : 'AUTO');
    const modelLabel = modelSelectionLabel(
      modelCatalog,
      selection.routingMode === 'AUTO' ? 'AUTO' : requestedModelKey,
    );
    if (input.fromCommand === true) this.announceTurn(requestId, input.content, modelLabel);
    const collect = this.collector(
      input.contextMode,
      configuration,
      session,
      input.content,
      input.collected,
    );
    const routed = await this.sendOnRuntime(
      {
        admission,
        attachments: input.attachments ?? [],
        content: input.content,
        researchMode: input.researchMode,
        modelLabel,
        requestId,
        selection,
        collect,
      },
      {
        contextMode: input.contextMode,
        researchMode: input.researchMode,
        requestId,
        selection,
        session,
        prompt: () => Promise.resolve(sent),
      },
    );
    if (routed) return;
    await this.dependencies.generations.enqueue(
      requestId,
      'chat',
      input.content,
      async (signal) => {
        this.dependencies.assertAdmission(admission);
        signal.throwIfAborted();
        const collected = await collect(signal);
        signal.throwIfAborted();
        const attachmentLease = await this.dependencies.attachments.acquire(
          input.attachments ?? [],
          signal,
          requestId,
        );
        try {
          signal.throwIfAborted();
          const threadId = await this.dependencies.conversations.threadForRequest(requestId);
          signal.throwIfAborted();
          const result = await this.dependencies.chat.send(
            {
              content: session.preparePrompt(sent),
              ...(sent === input.content ? {} : { clientIntent: input.content }),
              context: collected.files,
              contextReceipt: collected.receipt,
              ...selection,
              ...(input.researchMode === undefined ? {} : { researchMode: input.researchMode }),
              ...(attachmentLease.fileIds.length === 0 ? {} : { fileIds: attachmentLease.fileIds }),
              modelDisplayName: modelLabel,
              ...(threadId === undefined ? {} : { threadId }),
            },
            (event) => {
              if (!signal.aborted) {
                void this.dependencies.view()?.postEvent(event, requestId);
              }
            },
            signal,
            (activeThreadId) => {
              this.dependencies.activateThread(activeThreadId, requestId);
            },
            () => {
              attachmentLease.accept();
            },
          );
          signal.throwIfAborted();
          if (result.contextReceipt !== undefined) {
            this.dependencies.state.update({ contextReceipt: result.contextReceipt });
          }
          await this.dependencies.view()?.postResult(withAnswerText(result), requestId);
          this.offerFile(result.threadId);
        } catch (error: unknown) {
          await attachmentLease.rollback();
          throw error;
        }
      },
      {
        concurrencyKey: generationConcurrencyKey(sessionId, admission.threadId),
        modelLabel,
        retainedBytes: totalAttachmentBytes(input.attachments),
      },
    );
  }

  async compare(input: CompareInput): Promise<void> {
    refuseCompareUnderZeroRetention();
    const { admission, session } = await this.admit(input.admission);
    const configuration = this.dependencies.configuration.read();
    const modelCatalog = [...this.dependencies.state.snapshot.models];
    const selectedModels = input.modelKeys.map((key) => {
      const model = modelCatalog.find((entry) => entry.key === key);
      if (model === undefined) {
        throw new Error(vscode.l10n.t('One of the selected models is no longer available.'));
      }
      return model;
    });
    const models = selectedModels.map((model) => ({
      provider: model.provider,
      model: model.model,
    }));
    const judgeModel = input.judgeEnabled
      ? compareJudgeReference(input.judgeModelKey, input.modelKeys, modelCatalog)
      : undefined;
    if (input.judgeModelKey !== undefined && input.judgeEnabled && judgeModel === undefined) {
      throw new Error(vscode.l10n.t('One of the selected models is no longer available.'));
    }
    const requestId = input.requestId ?? randomUUID();
    const sessionId = await this.prepareConversation(
      admission,
      input.sessionId,
      requestId,
      input.content,
    );
    if (input.fromCommand === true) {
      this.announceTurn(
        requestId,
        input.content,
        selectedModels.map((model) => model.displayName).join(' + '),
      );
    }
    await this.dependencies.generations.enqueue(
      requestId,
      input.judgeEnabled ? 'judge' : 'compare',
      input.content,
      async (signal) => {
        this.dependencies.assertAdmission(admission);
        signal.throwIfAborted();
        const collected = await this.dependencies.collect(
          input.contextMode,
          configuration,
          session,
          input.content,
          signal,
        );
        signal.throwIfAborted();
        const attachmentLease = await this.dependencies.attachments.acquire(
          input.attachments ?? [],
          signal,
          requestId,
        );
        try {
          signal.throwIfAborted();
          attachmentLease.accept();
          const threadId = await this.dependencies.conversations.threadForRequest(requestId);
          signal.throwIfAborted();
          if (threadId !== undefined) {
            this.dependencies.activateThread(threadId, requestId);
          }
          const prompt = contextualPrompt(
            session.preparePrompt(await this.expanded(input.content)),
            collected.files,
            collected.receipt,
          );
          if (prompt.contextReceipt !== undefined) {
            this.dependencies.state.update({ contextReceipt: prompt.contextReceipt });
          }
          const response = await runCompare({
            backend: this.dependencies.backend(),
            request: {
              content: prompt.content,
              models,
              ...(input.researchMode === undefined ? {} : { researchMode: input.researchMode }),
              ...(attachmentLease.fileIds.length === 0 ? {} : { fileIds: attachmentLease.fileIds }),
              judgeEnabled: input.judgeEnabled,
              ...(input.judgeEnabled ? { judgeModel: judgeModel ?? null } : {}),
              ...(threadId === undefined ? {} : { threadId }),
            },
            signal,
            onAccepted: (acceptedThreadId) => {
              this.dependencies.activateThread(acceptedThreadId, requestId);
            },
            onLive: (change) => {
              if (!signal.aborted) {
                void this.dependencies.view()?.postCompareLive(change, requestId);
              }
            },
            onProgress: (event) => {
              void this.dependencies.view()?.postEvent(event, requestId);
            },
          });
          signal.throwIfAborted();
          await this.dependencies.view()?.postResult(
            {
              content: formatCompareResponse(response),
              compare: response,
            },
            requestId,
          );
        } catch (error: unknown) {
          await attachmentLease.rollback();
          throw error;
        }
      },
      {
        concurrencyKey: generationConcurrencyKey(sessionId, admission.threadId),
        modelLabel: selectedModels.map((model) => model.displayName).join(' + '),
        retainedBytes: totalAttachmentBytes(input.attachments),
      },
    );
  }

  async runReadOnly(
    kind: WorkflowKind,
    contextMode: ChatPromptInput['contextMode'],
    request: string,
    inputAdmission?: RequestAdmission,
    captured?: CollectedContext,
  ): Promise<void> {
    const { admission, session } = await this.admit(inputAdmission);
    const configuration = this.dependencies.configuration.read();
    const modelCatalog = [...this.dependencies.state.snapshot.models];
    const selection = currentModelSelection(configuration, modelCatalog);
    const requestId = randomUUID();
    const sessionId = await this.prepareConversation(admission, undefined, requestId, request);
    const requestedModelKey =
      configuration.routingMode === 'MANUAL_MODEL' ? configuration.selectedModel : 'AUTO';
    const modelLabel = modelSelectionLabel(
      modelCatalog,
      selection.routingMode === 'AUTO' ? 'AUTO' : requestedModelKey,
    );
    this.announceTurn(requestId, request, modelLabel);
    const buildPrompt = async (): Promise<string> => {
      const rules = await this.dependencies.projectRules(request);
      return buildAnalysisPrompt({
        kind,
        request,
        context: [],
        ...(rules.length === 0 ? {} : { rules }),
      });
    };
    const collect = this.collector(contextMode, configuration, session, request, captured);
    const routed = await this.sendOnRuntime(
      { admission, attachments: [], content: request, collect, modelLabel, requestId, selection },
      { contextMode, requestId, selection, session, prompt: buildPrompt },
    );
    if (routed) return;
    await this.dependencies.generations.enqueue(
      requestId,
      'chat',
      request,
      async (signal) => {
        this.dependencies.assertAdmission(admission);
        signal.throwIfAborted();
        const collected = await collect(signal);
        signal.throwIfAborted();
        const prompt = await buildPrompt();
        signal.throwIfAborted();
        const threadId = await this.dependencies.conversations.threadForRequest(requestId);
        signal.throwIfAborted();
        const result = await this.dependencies.chat.send(
          {
            content: session.preparePrompt(prompt),
            attribution: { kind: 'workflow', name: kind },
            context: collected.files,
            contextReceipt: collected.receipt,
            ...selection,
            modelDisplayName: modelLabel,
            ...(threadId === undefined ? {} : { threadId }),
          },
          (event) => {
            if (!signal.aborted) {
              void this.dependencies.view()?.postEvent(event, requestId);
            }
          },
          signal,
          (threadId) => {
            this.dependencies.activateThread(threadId, requestId);
          },
        );
        signal.throwIfAborted();
        if (result.contextReceipt !== undefined) {
          this.dependencies.state.update({ contextReceipt: result.contextReceipt });
        }
        await this.dependencies.view()?.postResult(withAnswerText(result), requestId);
      },
      {
        concurrencyKey: generationConcurrencyKey(sessionId, admission.threadId),
        modelLabel,
      },
    );
  }

  /**
   * Runs an edit command (fix, generate, tests, docs) as a V2 run that may
   * write, with the usual approvals. False means: use the older reviewed plan.
   */
  async runEdit(
    kind: WorkflowKind,
    contextMode: ChatPromptInput['contextMode'],
    request: string,
    captured?: CollectedContext,
  ): Promise<boolean> {
    if (this.dependencies.runtimeChat?.enabled() !== true) return false;
    const { admission, session } = await this.admit();
    const configuration = this.dependencies.configuration.read();
    const modelCatalog = [...this.dependencies.state.snapshot.models];
    const selection = currentModelSelection(configuration, modelCatalog);
    const requestId = randomUUID();
    const modelKey =
      configuration.routingMode === 'MANUAL_MODEL' ? configuration.selectedModel : 'AUTO';
    const modelLabel = modelSelectionLabel(
      modelCatalog,
      selection.routingMode === 'AUTO' ? 'AUTO' : modelKey,
    );
    const prompt = async (): Promise<string> =>
      buildAgentEditPrompt({
        kind,
        request,
        rules: await this.dependencies.projectRules(request),
        externalOutputRoots: admission.externalOutputRoots,
      });
    const collect = this.collector(contextMode, configuration, session, request, captured);
    const routed = await this.sendOnRuntime(
      {
        admission,
        attachments: [],
        content: request,
        collect,
        modelLabel,
        requestId,
        selection,
        writes: true,
      },
      { contextMode, requestId, selection, session, prompt, writes: true },
      // Opened only for a run: the older engine opens its own chat.
      async () => {
        await this.prepareConversation(admission, undefined, requestId, request);
        this.announceTurn(requestId, request, modelLabel);
      },
    );
    return routed;
  }

  /**
   * Puts a turn that was not typed in the composer into its chat. Without it the
   * panel has no place for the progress, the answer or the error.
   */
  announceTurn(requestId: string, content: string, modelLabel: string): void {
    void this.dependencies.view()?.postCommandTurn(requestId, content, modelLabel);
  }

  /**
   * The selection or open file, for a command that is about to open a chat tab.
   * Undefined for the other modes: they do not depend on the focused editor.
   */
  async captureEditorContext(
    contextMode: ChatPromptInput['contextMode'],
    request: string,
  ): Promise<CollectedContext | undefined> {
    if (contextMode !== 'selection' && contextMode !== 'file') return undefined;
    const { session } = await this.admit();
    const configuration = this.dependencies.configuration.read();
    return this.collector(contextMode, configuration, session, request)(undefined);
  }

  /** What was already read from the editor, or else a read made when the request runs. */
  private collector(
    contextMode: ChatPromptInput['contextMode'],
    configuration: ReturnType<ConfigurationService['read']>,
    session: SessionControlPort,
    request: string,
    captured?: CollectedContext,
  ): (signal?: AbortSignal) => Promise<CollectedContext> {
    return (signal) =>
      captured === undefined
        ? this.dependencies.collect(contextMode, configuration, session, request, signal)
        : Promise.resolve(captured);
  }

  private async expanded(content: string): Promise<string> {
    return (await this.dependencies.expandSkill?.(content)) ?? content;
  }

  /** Sends the turn as a V2 run when V2 carries all of it. False means: use the older path. */
  private async sendOnRuntime(
    turn: Omit<RuntimeChatTurn, 'prompt'>,
    candidate: RuntimeChatCandidate,
    onRouted?: () => Promise<void>,
  ): Promise<boolean> {
    const { runtimeChat } = this.dependencies;
    if (runtimeChat === undefined) return false;
    let prompt: string | undefined;
    try {
      prompt = await planRuntimeChat(runtimeChat, this.dependencies.state, candidate);
    } catch (error: unknown) {
      // Nothing is queued yet, so nothing else would release the conversation.
      this.dependencies.conversations.forgetRequest(turn.requestId);
      this.dependencies.view()?.releaseRequest(turn.requestId);
      throw error;
    }
    if (prompt === undefined) return false;
    await onRouted?.();
    await enqueueRuntimeChat({ ...this.dependencies, offerFile: this.offerFile }, runtimeChat, {
      ...turn,
      prompt,
    });
    return true;
  }

  private async admit(input?: RequestAdmission): Promise<{
    admission: RequestAdmission;
    session: SessionControlPort;
  }> {
    const admission = input ?? this.dependencies.captureAdmission();
    this.dependencies.assertAdmission(admission);
    const session = await admission.session;
    this.dependencies.assertAdmission(admission);
    return { admission, session };
  }

  private async prepareConversation(
    admission: RequestAdmission,
    sessionId: string | undefined,
    requestId: string,
    content: string,
  ): Promise<string> {
    try {
      const preparedSessionId = await this.dependencies.conversations.prepare(
        sessionId,
        requestId,
        content,
        {
          threadId: admission.threadId,
        },
      );
      this.dependencies.assertAdmission(admission);
      return preparedSessionId;
    } catch (error: unknown) {
      this.dependencies.conversations.forgetRequest(requestId);
      this.dependencies.view()?.releaseRequest(requestId);
      throw error;
    }
  }
}
