import type { AgentMode } from '../core/agent-mode.types';
import type { ChatAttachment } from '../core/chat-attachment';
import type { ConnectionProfile } from '../core/configuration';
import type { ContextMode } from '../core/context-mode';
import type { EffortMode } from '../core/effort-mode';
import type { ModelEffort } from '../core/model-effort';
import type { PermissionMode } from '../core/permission-policy.types';
import type { ResearchMode } from '../core/research-mode';
import type { SpeedMode } from '../core/speed-mode';
import type { ViewDensity } from '../core/view-density.types';
import type { RequestAdmission } from '../services/agent-coordinator.types';
import type { MentionSuggestions } from '../services/mention-suggestion.types';

interface SessionInput {
  sessionId: string;
}

interface PromptActionInput extends SessionInput {
  admission: RequestAdmission;
  content: string;
  attachments: ChatAttachment[];
  contextMode: ContextMode;
  researchMode: ResearchMode;
  requestId: string;
}

export interface ChatViewActions {
  agent(input: PromptActionInput & { modelKey: string }): Promise<void>;
  cancel(requestId?: string): Promise<void>;
  captureAdmission(threadId?: string): RequestAdmission;
  compare(
    input: PromptActionInput & {
      modelKeys: string[];
      judgeEnabled: boolean;
      judgeModelKey?: string | undefined;
    },
  ): Promise<void>;
  configureConnections(profile: ConnectionProfile): Promise<void>;
  configureLanguage(): Promise<void>;
  connect(profile: ConnectionProfile): Promise<void>;
  manageExternalOutputFolders(): Promise<void>;
  mentionSuggestions(text: string, caretIndex: number): Promise<MentionSuggestions>;
  logout(): Promise<void>;
  openFolder(): Promise<void>;
  /** The panel's running token total for a conversation, which only it knows. */
  conversationTokens(threadId: string, tokens: number): Promise<void>;
  /** The user's answer to an inline compaction offer. */
  compactionDecision(requestId: string, accept: boolean): Promise<void>;
  /** An offer no panel ever showed, whose conversation moved on or closed. */
  compactionOfferAbandoned(requestId: string): Promise<void>;
  /** Files dragged onto the composer from the editor or the explorer. */
  dropUris(uriList: string, shiftKey: boolean): Promise<void>;
  /** The composer microphone could not run; explain why and what works. */
  dictationUnavailable(code: string): Promise<void>;
  openThread(input: SessionInput & { threadId: string }): Promise<void>;
  refreshModels(): Promise<void>;
  reviewChanges(previewId?: string): Promise<void>;
  removeQueued(requestId: string): Promise<void>;
  resolveApproval(requestId: string, approved: boolean, forRun?: boolean): Promise<void>;
  answerQuestion(requestId: string, selection: unknown): void;
  runtimePause(): Promise<void>;
  runtimeResume(): Promise<void>;
  runtimeSteer(message: string): Promise<void>;
  runtimeStop(): Promise<void>;
  selectAgentMode(mode: AgentMode): Promise<void>;
  selectViewDensity(density: ViewDensity): Promise<void>;
  selectEffortMode(mode: EffortMode): Promise<void>;
  selectModelEffort(level: ModelEffort): Promise<void>;
  selectSpeedMode(mode: SpeedMode): Promise<void>;
  selectModel(modelKey: string): Promise<void>;
  selectPermissionMode(mode: PermissionMode, confirmed?: boolean): Promise<boolean>;
  selectWorkspaceFolder(folderKey: string): Promise<void>;
  send(input: PromptActionInput & { modelKey: string }): Promise<void>;
  undo(): Promise<void>;
}
