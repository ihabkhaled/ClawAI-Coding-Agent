export interface ModelTeamChangePorts {
  /** A read-only git operation in the selected folder; its output. */
  git(operation: 'diff' | 'status'): Promise<string>;
  /** Whether the selected folder is the top of a repository. */
  isRepositoryTop(): Promise<boolean>;
  /** The text of an ordinary file, or nothing: a link, a folder, or too big to send. */
  readText(path: string, maxBytes: number): Promise<string | undefined>;
  isExcluded(path: string): boolean;
}
