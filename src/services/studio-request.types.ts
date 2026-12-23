import type { ChatAttachment } from '../core/chat-attachment';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { AttachmentLease } from './attachment-request-service';
import type { QueuedAgentView } from './run-queued-agent.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

/** The collaborators one Runtime V2 request is driven through. */
export interface StudioRequestParts extends QueuedAgentView {
  readonly studio: Partial<Pick<VscodeRuntimeStudio, 'hooks'>> &
    Pick<VscodeRuntimeStudio, 'execute'>;
  acquireAttachments(
    attachments: ChatAttachment[],
    signal: AbortSignal,
    requestId: string,
  ): Promise<AttachmentLease>;
  /** The conversation the run belongs to, created when there is none yet. */
  thread(): Promise<string>;
}

export interface StudioRequest {
  readonly prompt: string;
  readonly attachments: ChatAttachment[];
  readonly selection: Pick<ResolvedModelSelection, 'model' | 'provider'>;
  readonly requestId: string;
  readonly signal: AbortSignal;
  /** Limits the run to local reads, whatever the permission mode says. */
  readonly readOnly?: boolean;
}
