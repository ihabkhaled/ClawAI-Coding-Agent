import type { AgentRunSnapshot } from '../core/agent-run';
import type { CollectedContext } from '../core/context-collector';
import type { ContextMode } from '../core/context-mode';
import type { ReviewChange } from '../core/edit-hunks.types';
import type { EditPlan, WorkspaceCommand } from '../core/edit-plan';
import type { ExternalOutputGrant } from '../core/external-output-grants';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { ReadOutsideHistory } from '../core/outside-answer.types';
import type { PermissionOperation } from '../core/permission-policy.types';
import type { ResearchMode } from '../core/research-mode';
import type { TokenReceipt } from '../core/token-telemetry';
import type { ChatResult, ChatSendInput } from './chat-service';
import type { RuntimeConfiguration } from './configuration-service';
import type { SafeEditResult } from './safe-edit-service';
import type { WorkflowKind } from './workflow-service';

export interface AgentRunContextPort {
  resolve(mode: ContextMode): Exclude<ContextMode, 'smart'>;
  collect(
    mode: Exclude<ContextMode, 'smart'>,
    configuration: RuntimeConfiguration,
  ): Promise<CollectedContext>;
  /** `request` names the files whose own rules are wanted too. */
  projectRules(request?: string): Promise<string>;
}

export interface AgentRunSessionPort {
  authorize(
    operation: PermissionOperation,
    details?: string[],
    signal?: AbortSignal,
  ): Promise<boolean>;
  isPlanMode(): boolean;
  preparePrompt(content: string): string;
}

export interface AgentRunChatPort {
  send(
    input: ChatSendInput,
    onEvent: (event: Record<string, unknown>) => void,
    signal?: AbortSignal,
    onThread?: (threadId: string) => void,
    onAccepted?: () => void,
  ): Promise<ChatResult>;
}

export interface AgentRunCommandPort {
  execute(command: WorkspaceCommand, signal: AbortSignal): Promise<CommandExecutionResult>;
}

export interface CommandExecutionResult {
  exitCode: number | undefined;
  stdout?: string;
  stderr?: string;
  durationMs?: number;
  truncated?: boolean;
}

export interface AgentRunEditPort extends AgentRunCommandPort {
  /** Asked before a write: whether an earlier answer of the thread brought outside text. */
  readonly earlierOutsideText?: ReadOutsideHistory;
  previewAndApply(
    plan: EditPlan,
    signal: AbortSignal,
    session?: AgentRunSessionPort,
    prompt?: string,
  ): Promise<SafeEditResult>;
}

export interface AgentRunInput {
  /** Read from the editor before the chat took the focus; used instead of reading it again. */
  collected?: CollectedContext;
  configuration: RuntimeConfiguration;
  content: string;
  contextMode: ContextMode;
  kind?: WorkflowKind;
  selection: ResolvedModelSelection & { modelDisplayName?: string };
  session?: AgentRunSessionPort;
  signal: AbortSignal;
  fileIds?: string[];
  prepareFileIds?: () => Promise<string[]>;
  onAccepted?: () => void;
  researchMode?: ResearchMode;
  threadId?: string;
  externalOutputRoots?: readonly ExternalOutputGrant[];
}

export interface AgentRunCallbacks {
  onEvent(event: Record<string, unknown>): void;
  onPhase(snapshot: AgentRunSnapshot): void;
  onThread(threadId: string): void;
}

export interface AgentRunResult {
  status: 'applied' | 'planned' | 'rejected';
  content: string;
  context: CollectedContext;
  editPlan?: EditPlan;
  previewId?: string;
  commandsExecuted?: boolean;
  commandsCompleted?: number;
  commandsTotal?: number;
  commandError?: string;
  commandResults?: CommandExecutionResult[];
  filesApplied?: boolean;
  /** The proposed changes the reviewer refused one by one. */
  rejectedChanges?: readonly ReviewChange[];
  /** New errors the editor reports in the files this run wrote. */
  newErrors?: number;
  threadId?: string;
  tokens?: TokenReceipt;
}

export type { AgentRunSnapshot } from '../core/agent-run';
