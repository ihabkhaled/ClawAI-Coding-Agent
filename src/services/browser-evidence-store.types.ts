/**
 * The file operations the store needs, scoped to one folder root.
 * Every path a caller passes in is relative to that root; the adapter that
 * implements this port owns turning a relative path into an absolute one, and
 * refuses one that leaves the root.
 */
export interface BrowserEvidenceStoreFilePort {
  writeFile(relativePath: string, data: Uint8Array | string): Promise<void>;
  /** The bytes, or undefined when the file is missing or larger than `maxBytes`. */
  readFile(relativePath: string, maxBytes: number): Promise<Uint8Array | undefined>;
  /** The report-folder names directly under the root (not recursive). */
  listDirectories(relativePath: string): Promise<readonly string[]>;
  /** Epoch milliseconds the folder was last written, or undefined if it is gone. */
  directoryModifiedAt(relativePath: string): Promise<number | undefined>;
  removeDirectory(relativePath: string): Promise<void>;
}

export interface BrowserEvidenceStoreOptions {
  readonly files: BrowserEvidenceStoreFilePort;
  /** Read at each cleanup, so a changed setting applies without a restart. */
  readonly retentionMs?: number | (() => number);
  /**
   * Folders that are not reports and were last written before this time are
   * never removed. It keeps files from before expiry existed until the user
   * has said what to do with them. Read at each cleanup.
   */
  readonly protectUntil?: () => number | undefined;
  /** Overridable for tests; defaults to `Date.now`. */
  readonly now?: () => number;
}
