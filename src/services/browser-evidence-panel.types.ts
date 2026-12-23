import type { BrowserEvidenceReportViewModel } from './browser-evidence-view-model.types';

/** Which report belongs to which conversation, newest last. Kept per workspace. */
export interface BrowserEvidenceIndexEntry {
  readonly reportId: string;
  readonly threadId: string;
}

export interface BrowserEvidenceIndex {
  read(): readonly BrowserEvidenceIndexEntry[];
  write(entries: readonly BrowserEvidenceIndexEntry[]): Promise<void>;
}

/** What the host tells `media/extras/browser-evidence.js`. */
export type BrowserEvidencePanelMessage =
  | {
      readonly kind: 'report';
      readonly threadId: string;
      readonly report: BrowserEvidenceReportViewModel;
    }
  | {
      readonly kind: 'image';
      readonly reportId: string;
      readonly screenshotId: string;
      /** A `data:` address, or null when the picture is gone or no longer matches its hash. */
      readonly source: string | null;
    }
  | { readonly kind: 'comment-sent' }
  | { readonly kind: 'comment-failed'; readonly message: string };

export interface BrowserEvidenceFollowUp {
  readonly text: string;
  readonly screenshot?: { readonly filename: string; readonly bytes: Uint8Array };
}

export interface BrowserEvidencePanelOptions {
  readonly index: BrowserEvidenceIndex;
  /** Posts to every open panel; each shows only its own conversation's report. */
  readonly broadcast: (message: BrowserEvidencePanelMessage) => Promise<void>;
  /** Whether the next model may be shown a screenshot. */
  readonly attachesImages: () => boolean;
  /**
   * Readies a turn in the conversation the check ran in. It throws when one
   * cannot start, which is asked before the comment is stored.
   */
  readonly prepareTurn: (
    threadId: string,
    sessionId: string,
  ) => (followUp: BrowserEvidenceFollowUp) => Promise<void>;
  readonly now?: () => Date;
}

/** The panel a message came from. */
export interface BrowserEvidencePanelReply {
  readonly sessionId: string;
  reply(message: BrowserEvidencePanelMessage): Promise<void>;
}
