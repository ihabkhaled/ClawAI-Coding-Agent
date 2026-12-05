/**
 * The file operations the store needs, scoped to one workspace folder root.
 * Every path a caller passes in is relative to that root; the adapter that
 * implements this port owns turning a relative path into an absolute one.
 */
export interface BrowserEvidenceStoreFilePort {
  writeFile(relativePath: string, data: Uint8Array | string): Promise<void>;
  /** The report-folder names directly under the root (not recursive). */
  listDirectories(relativePath: string): Promise<readonly string[]>;
  /** Epoch milliseconds the folder was last written, or undefined if it is gone. */
  directoryModifiedAt(relativePath: string): Promise<number | undefined>;
  removeDirectory(relativePath: string): Promise<void>;
}

export interface BrowserEvidenceStoreOptions {
  readonly files: BrowserEvidenceStoreFilePort;
  /** Overridable for tests; defaults to `DEFAULT_BROWSER_EVIDENCE_RETENTION_MS`. */
  readonly retentionMs?: number;
  /** Overridable for tests; defaults to `Date.now`. */
  readonly now?: () => number;
}
