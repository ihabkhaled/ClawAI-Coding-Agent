import type { CompactionOffer } from '../core/compaction-trigger-offers.types';
import type { ExtensionSnapshot } from '../core/extension-state';
import type { ConfigurationService } from './configuration-service';

/** What resolving the panel's own reports needs to reach. */
export interface PanelReportCollaborators {
  readonly snapshot: () => ExtensionSnapshot;
  readonly configuration: Pick<
    ConfigurationService,
    'answerFolderChoices' | 'pendingFolderChoices' | 'read'
  >;
  readonly workspaceRoot: () => string | undefined;
  readonly appendToComposer: (text: string) => Promise<void>;
  readonly compact: () => Promise<void>;
  /** Compacts the given conversation, or the focused one when none is named. */
  readonly compactSilently: (threadId?: string) => Promise<void>;
  /** Whether the conversation can still be compacted. */
  readonly threadExists: (threadId: string) => boolean;
  /** Shows the non-modal compaction offer; false when no panel can show it. */
  readonly offerCompaction: (offer: CompactionOffer) => Promise<boolean>;
}

export interface PanelReportHandlers {
  /**
   * The user sent a message from the composer. Starts the count of automatic
   * compactions again, and settles first which model and effort a folder may choose.
   */
  readonly beforeSend: () => Promise<void>;
  conversationTokens(threadId: string, tokens: number): Promise<void>;
  compactionDecision(requestId: string, accept: boolean): Promise<void>;
  compactionOfferAbandoned(requestId: string): Promise<void>;
  dropUris(uriList: string, shiftKey: boolean): Promise<void>;
}
