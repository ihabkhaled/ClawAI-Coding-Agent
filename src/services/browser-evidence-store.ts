import {
  BROWSER_EVIDENCE_REPORT_PREFIX,
  DEFAULT_BROWSER_EVIDENCE_RETENTION_MS,
  MAX_BROWSER_EVIDENCE_REPORTS,
  MAX_BROWSER_EVIDENCE_SCREENSHOT_BYTES,
  MAX_BROWSER_EVIDENCE_SCREENSHOTS,
} from '../core/browser-evidence-report.constants';
import { browserEvidenceReportSchema } from '../core/browser-evidence-report.schema';
import { hashBrowserArtifact } from '../core/browser-operation';
import { isSafeRelativeWorkspacePath, WORKSPACE_ROOT_PATH } from '../core/workspace-path-policy';

import type {
  BrowserEvidenceReport,
  BrowserEvidenceScreenshotRef,
} from '../core/browser-evidence-report.types';
import type { BrowserEvidenceStoreOptions } from './browser-evidence-store.types';

const REPORT_FILENAME = 'report.json';
/** Above the size a report can reach with every list at its cap. */
const MAX_REPORT_BYTES = 8 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** One plain name directly under the root, never a path. */
function isFolderName(name: string): boolean {
  return name.length > 0 && name !== '.' && name !== '..' && !/[\\/]/u.test(name);
}

function isReportFolder(name: string): boolean {
  return isFolderName(name) && name.startsWith(BROWSER_EVIDENCE_REPORT_PREFIX);
}

/**
 * Writes a browser evidence report and its screenshots under the browser
 * artifact root, one subfolder per report, and cleans up past the retention window
 * (item 15, "Browser evidence walkthrough"). A report with no owner-set
 * retention period falls back to `DEFAULT_BROWSER_EVIDENCE_RETENTION_MS`.
 */
export class BrowserEvidenceStore {
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: BrowserEvidenceStoreOptions) {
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

  /** The stored report, or undefined when it is gone, damaged or not a report. */
  async load(reportId: string): Promise<BrowserEvidenceReport | undefined> {
    if (!isReportFolder(reportId)) return undefined;
    const bytes = await this.options.files.readFile(
      `${reportId}/${REPORT_FILENAME}`,
      MAX_REPORT_BYTES,
    );
    if (bytes === undefined) return undefined;
    try {
      const parsed = browserEvidenceReportSchema.safeParse(
        JSON.parse(new TextDecoder().decode(bytes)),
      );
      return parsed.success && parsed.data.reportId === reportId ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Copies one screenshot the browser saved into the report's folder, while the
   * file is still the one the evidence attests to: a later step may reuse its
   * name. Undefined when it is missing, too large, changed, or not a PNG.
   */
  async keepScreenshot(
    reportId: string,
    screenshotId: string,
    source: { readonly relativePath: string; readonly hash: string },
  ): Promise<string | undefined> {
    const bytes = await this.verifiedPng(source.relativePath, source.hash);
    if (bytes === undefined) return undefined;
    const storedPath = `${reportId}/${screenshotId}.png`;
    await this.options.files.writeFile(storedPath, bytes);
    return storedPath;
  }

  /** One screenshot of a stored report, checked against the hash it was captured with. */
  async readScreenshot(
    report: BrowserEvidenceReport,
    screenshotId: string,
  ): Promise<Uint8Array | undefined> {
    const ref = report.screenshots.find((entry) => entry.screenshotId === screenshotId);
    return ref === undefined ? undefined : this.verifiedPng(ref.relativePath, ref.hash);
  }

  /** Runs one read-change-write at a time, so a comment and a run cannot undo each other. */
  exclusive<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async remove(reportId: string): Promise<void> {
    if (isReportFolder(reportId)) await this.options.files.removeDirectory(reportId);
  }

  /**
   * Removes every folder past the retention window, the browser's own session
   * folders included, then the oldest reports beyond the count limit. Returns
   * the names removed. A folder that cannot be removed is tried again next time.
   */
  async cleanupExpired(): Promise<readonly string[]> {
    const window = this.retentionWindow();
    const protectUntil = this.options.protectUntil?.();
    const removed: string[] = [];
    const kept: { readonly name: string; readonly modifiedAt: number }[] = [];
    for (const name of await this.options.files.listDirectories(WORKSPACE_ROOT_PATH)) {
      if (!isFolderName(name)) continue;
      const modifiedAt = await this.options.files.directoryModifiedAt(name);
      if (modifiedAt === undefined) continue;
      if (protectUntil !== undefined && !isReportFolder(name) && modifiedAt < protectUntil)
        continue;
      if (this.now() - modifiedAt <= window) kept.push({ name, modifiedAt });
      else if (await this.tryRemove(name)) removed.push(name);
    }
    const surplus = kept
      .filter(({ name }) => isReportFolder(name))
      .sort((left, right) => right.modifiedAt - left.modifiedAt)
      .slice(MAX_BROWSER_EVIDENCE_REPORTS);
    for (const { name } of surplus) if (await this.tryRemove(name)) removed.push(name);
    return removed;
  }

  private retentionWindow(): number {
    const { retentionMs } = this.options;
    if (typeof retentionMs === 'function') return retentionMs();
    return retentionMs ?? DEFAULT_BROWSER_EVIDENCE_RETENTION_MS;
  }

  /** Folders that are not reports: the browser's own session folders, PDFs and downloads. */
  async otherFolders(): Promise<readonly string[]> {
    const names = await this.options.files.listDirectories(WORKSPACE_ROOT_PATH);
    return names.filter((name) => isFolderName(name) && !isReportFolder(name));
  }

  private async tryRemove(name: string): Promise<boolean> {
    try {
      await this.options.files.removeDirectory(name);
      return true;
    } catch {
      return false;
    }
  }

  private async verifiedPng(relativePath: string, hash: string): Promise<Uint8Array | undefined> {
    const bytes = await this.options.files.readFile(
      relativePath,
      MAX_BROWSER_EVIDENCE_SCREENSHOT_BYTES,
    );
    if (bytes === undefined || hashBrowserArtifact(bytes) !== hash) return undefined;
    return PNG_SIGNATURE.every((byte, index) => bytes[index] === byte) ? bytes : undefined;
  }
}
