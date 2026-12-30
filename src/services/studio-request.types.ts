import type { ChatAttachment } from '../core/chat-attachment';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { ResearchMode } from '../core/research-mode';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type { AttachmentLease } from './attachment-request-service';
import type { QueuedAgentView } from './run-queued-agent.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

/** The collaborators one Runtime V2 request is driven through. */
export interface StudioRequestParts extends QueuedAgentView {
  readonly studio: Partial<Pick<VscodeRuntimeStudio, 'approvals' | 'backendTools' | 'hooks'>> &
    Pick<VscodeRuntimeStudio, 'execute'>;
  acquireAttachments(
    attachments: ChatAttachment[],
    signal: AbortSignal,
    requestId: string,
  ): Promise<AttachmentLease>;
  /** The conversation the run belongs to, created when there is none yet. */
  thread(): Promise<string>;
  /** Told once a chat answer is in, for what the server makes after it. */
  answered?(threadId: string): void;
}

export interface StudioRequest {
  readonly prompt: string;
  /** The user's own words, when the prompt was composed around them. */
  readonly request?: string;
  readonly attachments: ChatAttachment[];
  readonly selection: Pick<ResolvedModelSelection, 'model' | 'provider'>;
  readonly requestId: string;
  readonly signal: AbortSignal;
  /** Limits the run to local reads, whatever the permission mode says. */
  readonly readOnly?: boolean;
  /** Offers no tool at all: the workspace has no read tool. */
  readonly noTools?: boolean;
  /** The composer's Web research choice, for the run's own web tool; absent offers it. */
  readonly webMode?: ResearchMode;
  /** Extra run-start fields the server said it accepts. */
  readonly carriers?: RuntimeStartCarriers;
}
