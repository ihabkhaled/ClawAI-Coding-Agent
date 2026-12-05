import {
  DEFAULT_BROWSER_EVIDENCE_RETENTION_MS,
  MAX_BROWSER_EVIDENCE_SCREENSHOTS,
} from '../core/browser-evidence-report.constants';
import { isSafeRelativeWorkspacePath, WORKSPACE_ROOT_PATH } from '../core/workspace-path-policy';

import type {
  BrowserEvidenceReport,
  BrowserEvidenceScreenshotRef,
} from '../core/browser-evidence-report.types';
import type { BrowserEvidenceStoreOptions } from './browser-evidence-store.types';

const REPORT_FILENAME = 'report.json';

/**
 * Writes a browser evidence report and its screenshots to a workspace-scoped
 * folder, one subfolder per report, and cleans up past the retention window
 * (item 15, "Browser evidence walkthrough"). A report with no owner-set
 * retention period falls back to `DEFAULT_BROWSER_EVIDENCE_RETENTION_MS`.
 */
export class BrowserEvidenceStore {
  private readonly retentionMs: number;
  private readonly now: () => number;

  constructor(private readonly options: BrowserEvidenceStoreOptions) {
    this.retentionMs = options.retentionMs ?? DEFAULT_BROWSER_EVIDENCE_RETENTION_MS;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Persists the report and whichever of its screenshots the caller has
   * bytes for. A screenshot the caller has no bytes for keeps its existing
   * `relativePath` unchanged; the report is never refused for a screenshot
   * that could not be read. Returns the report as stored, with every saved
   * screenshot's `relativePath` rewritten to its location under the report
   * folder.
   */
  async save(
    report: BrowserEvidenceReport,
    screenshotBytes: ReadonlyMap<string, Uint8Array>,
  ): Promise<BrowserEvidenceReport> {
    if (!isSafeRelativeWorkspacePath(report.reportId)) {
      throw new Error('Browser evidence report id is not a safe folder name');
    }
    const screenshots: BrowserEvidenceScreenshotRef[] = [];
    for (const ref of report.screenshots.slice(0, MAX_BROWSER_EVIDENCE_SCREENSHOTS)) {
      const bytes = screenshotBytes.get(ref.screenshotId);
      if (bytes === undefined) {
        screenshots.push(ref);
        continue;
      }
      const storedPath = `${report.reportId}/${ref.screenshotId}.png`;
      await this.options.files.writeFile(storedPath, bytes);
      screenshots.push({ ...ref, relativePath: storedPath });
    }
    const stored: BrowserEvidenceReport = { ...report, screenshots };
    await this.options.files.writeFile(
      `${report.reportId}/${REPORT_FILENAME}`,
      JSON.stringify(stored),
    );
    return stored;
  }

  /** Removes every report folder past the retention window; returns their ids. */
  async cleanupExpired(): Promise<readonly string[]> {
    const now = this.now();
    const removed: string[] = [];
    for (const reportId of await this.options.files.listDirectories(WORKSPACE_ROOT_PATH)) {
      if (!isSafeRelativeWorkspacePath(reportId)) continue;
      const modifiedAt = await this.options.files.directoryModifiedAt(reportId);
      if (modifiedAt === undefined) continue;
      if (now - modifiedAt <= this.retentionMs) continue;
      await this.options.files.removeDirectory(reportId);
      removed.push(reportId);
    }
    return removed;
  }
}
