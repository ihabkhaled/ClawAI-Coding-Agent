import type { DurableRunJournal } from './durable-run-journal';

/** One local calendar day: from its first moment up to the first moment of the next. */
export interface ReportDay {
  /** `YYYY-MM-DD` in local time. */
  readonly key: string;
  readonly start: Date;
  readonly end: Date;
}

export interface OwnCommit {
  readonly hash: string;
  readonly committedAt: string;
  readonly subject: string;
}

export interface ReportConversation {
  readonly title: string;
  readonly finished: number;
  readonly stopped: number;
  readonly unfinished: number;
}

export interface DailyReport {
  readonly day: ReportDay;
  /** Undefined when git could not answer, which is not the same as no commits. */
  readonly commits: readonly OwnCommit[] | undefined;
  readonly commitsCut: boolean;
  readonly conversations: readonly ReportConversation[];
  readonly conversationsCut: boolean;
}

export interface DailyReportInput {
  readonly day: ReportDay;
  readonly commits: readonly OwnCommit[] | undefined;
  readonly journals: readonly DurableRunJournal[];
  readonly account: string;
  readonly workspace: string;
  /** The title of a conversation, when the history still has one. */
  readonly titleOf: (threadId: string) => string | undefined;
}

/** Text of the page, already in the user's language. */
export interface DailyReportLabels {
  readonly title: string;
  readonly commits: string;
  readonly noCommits: string;
  readonly commitsUnavailable: string;
  readonly conversations: string;
  readonly noConversations: string;
  readonly outcome: (finished: string, stopped: string, unfinished: string) => string;
  readonly cut: (shown: string) => string;
  readonly retention: string;
  readonly summary: string;
  readonly writeSummary: string;
  readonly summaryCost: string;
  readonly writing: string;
  readonly rightsReserved: string;
}

export type DailyReportSummary =
  | { readonly state: 'offered' }
  | { readonly state: 'writing' }
  | { readonly state: 'written'; readonly text: string }
  | { readonly state: 'failed'; readonly message: string };

export interface DailyReportPage {
  readonly report: DailyReport;
  readonly labels: DailyReportLabels;
  readonly summary: DailyReportSummary;
  /** Zero data retention keeps run history in memory, so earlier runs are unknown. */
  readonly zeroRetention: boolean;
  readonly language: string;
  readonly nonce: string;
  readonly summaryCommand: string;
}
