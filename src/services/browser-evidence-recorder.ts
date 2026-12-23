import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { buildBrowserEvidenceReport } from '../core/browser-evidence-report';
import {
  BROWSER_EVIDENCE_REPORT_PREFIX,
  MAX_BROWSER_EVIDENCE_SCREENSHOTS,
  MAX_BROWSER_EVIDENCE_STEPS,
} from '../core/browser-evidence-report.constants';
import { browserOperationSchema } from '../core/browser-operation';
import { browserReferenceUrl } from '../core/browser-reference';
import { BrowserEvidenceCapture } from '../infrastructure/browser-evidence-capture';

import type {
  BrowserEvidenceConsoleEntry,
  BrowserEvidenceNetworkEntry,
  BrowserEvidenceReport,
  BrowserEvidenceStepInput,
} from '../core/browser-evidence-report.types';
import type {
  BrowserEvidencePage,
  BrowserEvidenceRecorderOptions,
} from './browser-evidence-recorder.types';
import type { BrowserEvidenceStore } from './browser-evidence-store';
import type { BrowserCall, BrowserCallObserver } from './browser-evidence-tap.types';

/** The part of a browser result the report reads; anything else is ignored. */
const resultSchema = z.object({
  evidence: z.object({
    timestamp: z.string().min(1).max(40),
    origin: z.string().max(2_048).optional(),
    artifactPath: z.string().min(1).max(1_024).optional(),
    artifactHash: z.string().min(1).max(100).optional(),
  }),
});

/** The only two operations whose saved file is a picture of the page. */
const SCREENSHOT_OPERATIONS: ReadonlySet<string> = new Set(['screenshot', 'observe']);

interface PageCapture {
  readonly page: BrowserEvidencePage;
  readonly capture: BrowserEvidenceCapture;
}

interface Recording {
  readonly reportId: string;
  readonly createdAt: string;
  /** Asked when recording starts: the run's binding may be gone once it ends. */
  readonly thread: Promise<string | undefined>;
  readonly browserSessionId: string;
  readonly steps: BrowserEvidenceStepInput[];
  readonly captures: PageCapture[];
  readonly screenshots: Map<string, { readonly path: string; readonly hash: string }>;
  screenshotsAsked: number;
  consoleSeen: number;
  networkSeen: number;
  dropped: boolean;
  /** File work, in order: a report is written only after its screenshots are copied. */
  work: Promise<void>;
}

/**
 * Turns the browser calls of one run into one report (item 15, "Browser
 * evidence walkthrough"): steps, screenshots, console and network errors.
 *
 * The report is written when the agent closes the browser and again when the
 * run ends, under the same id, so a run has one report however it ends.
 */
export class BrowserEvidenceRecorder implements BrowserCallObserver {
  private readonly recordings = new Map<string, Recording>();
  /** Open pages by browser session: a browser can outlive the run that opened it. */
  private readonly pages = new Map<string, BrowserEvidencePage[]>();

  constructor(
    private readonly store: BrowserEvidenceStore,
    private readonly options: BrowserEvidenceRecorderOptions,
  ) {}

  /** The runs still being recorded. */
  activeRuns(): readonly string[] {
    return [...this.recordings.keys()];
  }

  /** Starts listening before the call, so the errors it causes are not missed. */
  started(call: BrowserCall): void {
    if (this.options.zeroRetention()) {
      this.dropAll();
      return;
    }
    const { browserSessionId } = call;
    if (browserSessionId === undefined) return;
    const recording = this.recordings.get(this.options.ownerRun(call.runId));
    if (recording !== undefined) this.listen(recording, browserSessionId);
    else if (this.openPages(browserSessionId).length > 0) this.recordingFor(call, browserSessionId);
  }

  completed(call: BrowserCall, structured: unknown): void {
    const parsed = resultSchema.safeParse(structured);
    const { browserSessionId } = call;
    // `wait-ready` probes a server without a browser, so it carries no evidence.
    if (!parsed.success || browserSessionId === undefined || this.options.zeroRetention()) return;
    if (call.operation === 'new-tab') this.trackPage(browserSessionId);
    const recording = this.recordingFor(call, browserSessionId);
    this.listen(recording, browserSessionId);
    const { evidence } = parsed.data;
    const stepId = this.addStep(recording, call, {
      timestamp: evidence.timestamp,
      ...(evidence.origin === undefined ? {} : { origin: evidence.origin }),
    });
    const { artifactPath, artifactHash } = evidence;
    if (
      stepId !== undefined &&
      artifactPath !== undefined &&
      artifactHash !== undefined &&
      SCREENSHOT_OPERATIONS.has(call.operation)
    ) {
      this.keepScreenshot(recording, stepId, { relativePath: artifactPath, hash: artifactHash });
    }
    if (call.operation === 'close') {
      this.pages.delete(browserSessionId);
      this.save(recording);
    }
  }

  failed(call: BrowserCall, error: unknown): void {
    const { browserSessionId } = call;
    if (browserSessionId === undefined || this.options.zeroRetention()) return;
    this.addStep(this.recordingFor(call, browserSessionId), call, {
      timestamp: this.now().toISOString(),
      failureText: error instanceof Error ? error.message : String(error),
    });
  }

  /** Writes the run's report and stops recording it. */
  async finish(runId: string): Promise<void> {
    const recording = this.recordings.get(runId);
    if (recording === undefined) return;
    this.recordings.delete(runId);
    if (this.options.zeroRetention()) this.drop(recording);
    else this.save(recording);
    for (const { capture } of recording.captures) capture.stop();
    await recording.work;
  }

  /** Forgets everything unsaved, and deletes what was already copied for it. */
  dropAll(): void {
    for (const recording of this.recordings.values()) {
      for (const { capture } of recording.captures) capture.stop();
      this.drop(recording);
    }
    this.recordings.clear();
  }

  dispose(): void {
    for (const recording of this.recordings.values()) {
      for (const { capture } of recording.captures) capture.stop();
    }
    this.recordings.clear();
    this.pages.clear();
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  private recordingFor(call: BrowserCall, browserSessionId: string): Recording {
    const runId = this.options.ownerRun(call.runId);
    const known = this.recordings.get(runId);
    if (known !== undefined) return known;
    const recording: Recording = {
      reportId: this.options.newReportId?.() ?? `${BROWSER_EVIDENCE_REPORT_PREFIX}${randomUUID()}`,
      createdAt: this.now().toISOString(),
      thread: this.options.threadFor(runId).catch(() => undefined),
      browserSessionId,
      steps: [],
      captures: [],
      screenshots: new Map(),
      screenshotsAsked: 0,
      consoleSeen: 0,
      networkSeen: 0,
      dropped: false,
      work: Promise.resolve(),
    };
    this.recordings.set(runId, recording);
    this.listen(recording, browserSessionId);
    return recording;
  }

  private openPages(browserSessionId: string): readonly BrowserEvidencePage[] {
    return (this.pages.get(browserSessionId) ?? []).filter((page) => !page.isClosed());
  }

  private trackPage(browserSessionId: string): void {
    const page = this.options.latestPage();
    if (page === undefined) return;
    const others = this.openPages(browserSessionId).filter((candidate) => candidate !== page);
    this.pages.set(browserSessionId, [...others, page]);
  }

  private listen(recording: Recording, browserSessionId: string): void {
    for (const page of this.openPages(browserSessionId)) {
      if (recording.captures.some((entry) => entry.page === page)) continue;
      const capture = new BrowserEvidenceCapture(page, {
        errorsOnly: true,
        now: () => this.now().toISOString(),
      });
      recording.captures.push({ page, capture });
    }
  }

  private entriesOf(recording: Recording): {
    readonly consoleEntries: readonly BrowserEvidenceConsoleEntry[];
    readonly networkEntries: readonly BrowserEvidenceNetworkEntry[];
  } {
    const collected = recording.captures.map(({ capture }) => capture.collect());
    const byTime = (left: { timestamp: string }, right: { timestamp: string }): number =>
      left.timestamp.localeCompare(right.timestamp);
    return {
      consoleEntries: collected.flatMap(({ consoleEntries }) => consoleEntries).sort(byTime),
      // Origin and path only: a query string is where codes and signatures live.
      networkEntries: collected
        .flatMap(({ networkEntries }) => networkEntries)
        .map((entry) => ({ ...entry, url: browserReferenceUrl(entry.url).url }))
        .sort(byTime),
    };
  }

  private addStep(
    recording: Recording,
    call: BrowserCall,
    detail: Pick<BrowserEvidenceStepInput, 'timestamp' | 'origin' | 'failureText'>,
  ): string | undefined {
    const operation = browserOperationSchema.shape.operation.safeParse(call.operation);
    if (!operation.success || recording.steps.length >= MAX_BROWSER_EVIDENCE_STEPS)
      return undefined;
    const { consoleEntries, networkEntries } = this.entriesOf(recording);
    const evidenceId = `step-${String(recording.steps.length + 1)}`;
    recording.steps.push({
      evidenceId,
      operation: operation.data,
      ...detail,
      consoleFailures: consoleEntries.slice(recording.consoleSeen).map(({ message }) => message),
      networkFailures: networkEntries.slice(recording.networkSeen).map(({ url }) => url),
    });
    recording.consoleSeen = consoleEntries.length;
    recording.networkSeen = networkEntries.length;
    return evidenceId;
  }

  private keepScreenshot(
    recording: Recording,
    stepId: string,
    source: { readonly relativePath: string; readonly hash: string },
  ): void {
    if (recording.screenshotsAsked >= MAX_BROWSER_EVIDENCE_SCREENSHOTS) return;
    recording.screenshotsAsked += 1;
    this.enqueue(recording, async () => {
      if (recording.dropped) return;
      const path = await this.store.keepScreenshot(recording.reportId, stepId, source);
      if (path !== undefined) recording.screenshots.set(stepId, { path, hash: source.hash });
    });
  }

  private save(recording: Recording): void {
    if (recording.steps.length === 0) return;
    this.enqueue(recording, async () => {
      if (recording.dropped) return;
      const report = this.reportOf(recording, await recording.thread);
      const saved = await this.store.exclusive(async () => {
        const earlier = await this.store.load(recording.reportId);
        return this.store.save({ ...report, comments: earlier?.comments ?? [] }, new Map());
      });
      await this.options.saved(saved);
    });
  }

  private reportOf(recording: Recording, threadId: string | undefined): BrowserEvidenceReport {
    return buildBrowserEvidenceReport({
      reportId: recording.reportId,
      sessionId: recording.browserSessionId,
      ...(threadId === undefined ? {} : { threadId }),
      createdAt: recording.createdAt,
      operations: recording.steps.map((step) => {
        const shot = recording.screenshots.get(step.evidenceId);
        return shot === undefined
          ? step
          : { ...step, artifactPath: shot.path, artifactHash: shot.hash };
      }),
      ...this.entriesOf(recording),
    });
  }

  private drop(recording: Recording): void {
    recording.dropped = true;
    this.enqueue(recording, () => this.store.remove(recording.reportId));
  }

  private enqueue(recording: Recording, work: () => Promise<void>): void {
    recording.work = recording.work.then(work).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.options.warn(`Browser evidence was not saved: ${reason}.`);
    });
  }
}
