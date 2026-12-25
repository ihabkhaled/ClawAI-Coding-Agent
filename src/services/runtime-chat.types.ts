import type { ChatAttachment } from '../core/chat-attachment';
import type { CollectedContext } from '../core/context-collector';
import type { ContextMode } from '../core/context-mode';
import type { ExtensionState } from '../core/extension-state';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { ResearchMode } from '../core/research-mode';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { RequestAdmission } from './agent-coordinator.types';
import type { AttachmentRequestService } from './attachment-request-service';
import type { ChatService } from './chat-service';
import type { ConversationSessionService } from './conversation-session-service';
import type { GenerationScheduler } from './generation-scheduler';
import type { SessionControlPort } from './session-control.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

/** What lets chat use Runtime V2. Absent, every chat turn takes the older path. */
export interface RuntimeChatPort {
  /** The user's own `clawAI.chat.useRuntimeV2`; read per turn. */
  readonly enabled: () => boolean;
  readonly logger: OutputLogger;
  readonly studio: Pick<VscodeRuntimeStudio, 'execute'>;
  /** Says once that the server is too old to carry this turn. */
  readonly oldServer?: () => void;
}

/** One chat turn asking whether it can go through Runtime V2. */
export interface RuntimeChatCandidate {
  readonly contextMode: ContextMode;
  readonly researchMode?: ResearchMode | undefined;
  readonly requestId: string;
  readonly selection: ResolvedModelSelection;
  readonly session: Pick<SessionControlPort, 'preparePrompt'>;
  /** Built only when the turn qualifies, because it may read the project rules. */
  readonly prompt: () => Promise<string>;
  /** An edit command: the run may change files. */
  readonly writes?: boolean;
}

/** One chat turn that qualified. */
export interface RuntimeChatTurn {
  readonly admission: RequestAdmission;
  readonly attachments: ChatAttachment[];
  /** What the user typed: the queue entry and the conversation's title. */
  readonly content: string;
  /** Reads the chosen context when the turn's turn comes, as the older path does. */
  readonly collect: (signal: AbortSignal) => Promise<CollectedContext>;
  readonly modelLabel: string;
  readonly prompt: string;
  /** Web research chosen in the composer, on a server that runs it. */
  readonly researchMode?: ResearchMode | undefined;
  readonly requestId: string;
  readonly selection: ResolvedModelSelection;
  /** An edit command: the run may change files and run commands, with the usual approvals. */
  readonly writes?: boolean;
}

export interface RuntimeChatHost {
  assertAdmission(admission: RequestAdmission): void;
  readonly attachments: AttachmentRequestService;
  readonly chat: ChatService;
  readonly conversations: ConversationSessionService;
  readonly generations: GenerationScheduler;
  readonly state: ExtensionState;
  view(): ChatViewProvider | null;
  /** Offers the file a finished chat answer is having made. */
  offerFile?(threadId: string): void;
}
