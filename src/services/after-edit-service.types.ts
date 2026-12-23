import type {
  AfterEditReport,
  AfterEditTarget,
  ProblemReading,
  WrittenFile,
} from '../core/after-edit-checks.types';

/** The editor's problems for one file, once they stop changing or the wait is over. */
export interface EditorProblemsPort {
  read(target: AfterEditTarget, limitMs: number, signal?: AbortSignal): Promise<ProblemReading>;
}

export interface DocumentFormatterPort {
  /** Formats the file in place and returns its new text, or nothing when it is as written. */
  format(file: WrittenFile, signal?: AbortSignal): Promise<string | undefined>;
}

export interface AfterEditWatch {
  /** Never rejects: the edit is already on disk, so a failed check must not fail it. */
  finish(signal?: AbortSignal): Promise<AfterEditReport | undefined>;
}

/** What both edit paths may ask for around an edit of the agent. */
export interface AfterEditPort {
  /** Call before the edit. Never rejects; nothing when the check is off. */
  watch(
    targets: readonly AfterEditTarget[],
    runId: string,
    signal?: AbortSignal,
  ): Promise<AfterEditWatch | undefined>;
  /**
   * Call after the write, inside the lock of the edit. Never rejects.
   *
   * Returns the final text by position in `files`, only for files that changed.
   */
  format(files: readonly WrittenFile[], signal?: AbortSignal): Promise<ReadonlyMap<number, string>>;
}

export interface AfterEditDependencies {
  readonly problems: EditorProblemsPort;
  readonly formatter: DocumentFormatterPort;
  readonly isTrusted: () => boolean;
  readonly checksProblems: () => boolean;
  readonly formatsFiles: () => boolean;
  /** The repair limit was reached for these files; the user has to know. */
  readonly stopped: (paths: readonly string[]) => void;
  readonly now?: () => number;
}
