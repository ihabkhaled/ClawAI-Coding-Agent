import type { ChatAttachment } from '../core/chat-attachment';
import type { CollectedContext } from '../core/context-collector';
import type { ContextMode } from '../core/context-mode';
import type { ExternalOutputGrant, ExternalOutputGrantStore } from '../core/external-output-grants';
import type { ResearchMode } from '../core/research-mode';
import type { SessionControlPort } from './session-control.types';
import type { WorkflowKind } from './workflow-service';

export interface RequestAdmission {
  readonly boundaryEpoch: number;
  readonly boundarySignal: AbortSignal;
  readonly session: Promise<SessionControlPort>;
  readonly threadId: string | undefined;
  readonly workspaceFolderKey: string | undefined;
  readonly externalOutputRoots: readonly ExternalOutputGrant[];
}

export type { ExternalOutputGrantStore };

export interface ChatPromptInput {
  admission?: RequestAdmission;
  attachments?: ChatAttachment[];
  /** Started by an editor command, not typed in the composer: the chat has no turn for it yet. */
  fromCommand?: true;
  /** Read from the editor before the chat took the focus. */
  collected?: CollectedContext;
  content: string;
  contextMode: ContextMode;
  modelKey?: string;
  researchMode?: ResearchMode;
  requestId?: string;
  sessionId?: string;
}

export interface CompareInput {
  admission?: RequestAdmission;
  attachments?: ChatAttachment[];
  /** Started by an editor command, not typed in the composer: the chat has no turn for it yet. */
  fromCommand?: true;
  content: string;
  contextMode: ContextMode;
  modelKeys: string[];
  researchMode?: ResearchMode;
  judgeEnabled: boolean;
  /** The catalog key of the judge the user picked; none means the first selected model. */
  judgeModelKey?: string | undefined;
  requestId?: string;
  sessionId?: string;
}

export interface AgentWorkflowInput {
  admission?: RequestAdmission;
  attachments?: ChatAttachment[];
  /** Read from the editor before the chat took the focus. */
  collected?: CollectedContext;
  content: string;
  contextMode: ContextMode;
  kind: WorkflowKind;
  modelKey?: string;
  researchMode?: ResearchMode;
  sessionId?: string;
}

/** What a coding-agent run is started with. */
export interface RunAgentInput {
  admission?: RequestAdmission;
  attachments?: ChatAttachment[];
  content: string;
  contextMode: ContextMode;
  modelKey?: string;
  researchMode?: ResearchMode;
  requestId?: string;
  sessionId?: string;
}
