/** How to read a Windows short name: any one may hide a protected name, or only those that could. */
export type ShortNameRule = 'any' | 'likely';

/** One tool call, as much of it as the protected-path check reads. */
export interface ProtectedPathCall {
  readonly toolName: string;
  readonly operation: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

/**
 * What the check may learn from the disk. The host supplies it, so the check
 * itself stays pure. Without `landing` a link or short name is judged by its
 * spelling alone; without `readText` package.json is not compared.
 */
export interface ProtectedPathPorts {
  /**
   * The path as the disk sees it: relative to the root when it is inside, whole
   * when it is outside, before and after links and short names. Empty when unknown.
   */
  readonly landing?: ((rootKey: string | undefined, path: string) => readonly string[]) | undefined;
  /** The text of a file, or undefined when it is missing or cannot be read. */
  readonly readText?:
    ((rootKey: string | undefined, path: string) => string | undefined) | undefined;
}

/** A command: the program when it is known apart, the words after it, and the folder it runs in. */
export interface ProtectedCommand {
  readonly program: string | undefined;
  readonly words: readonly string[];
  readonly cwd: string;
  readonly rootKey: string | undefined;
}

/** One file operation, whichever tool asked for it. `kind` is the operation that was called. */
export interface ProtectedFileOperation {
  readonly kind: string;
  readonly rootKey: string | undefined;
  readonly path: string | undefined;
  /** Where a rename or copy goes. Every argument that could say so is kept, so a decoy hides nothing. */
  readonly destinations: readonly string[];
  readonly fields: Readonly<Record<string, unknown>>;
}
