import type { BrowserEvidenceReport } from '../core/browser-evidence-report.types';
import type { BrowserEvidenceCapturePage } from '../infrastructure/browser-evidence-capture.types';

/** A page the agent's browser has open. */
export interface BrowserEvidencePage extends BrowserEvidenceCapturePage {
  isClosed(): boolean;
}

export interface BrowserEvidenceRecorderOptions {
  /** The page the browser opened most recently; read right after a `new-tab`. */
  readonly latestPage: () => BrowserEvidencePage | undefined;
  /** While it is on, nothing is recorded or written. */
  readonly zeroRetention: () => boolean;
  /** The conversation a run belongs to. */
  readonly threadFor: (runId: string) => Promise<string | undefined>;
  /** The run a report is filed under: a sub-agent's calls belong to the run that started it. */
  readonly ownerRun: (runId: string) => string;
  readonly saved: (report: BrowserEvidenceReport) => Promise<void>;
  readonly warn: (message: string) => void;
  readonly now?: () => Date;
  readonly newReportId?: () => string;
}
