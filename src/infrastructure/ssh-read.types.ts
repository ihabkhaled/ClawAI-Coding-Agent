export interface SshProcessResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly truncated: boolean;
  readonly timedOut: boolean;
}

/** Runs the ssh program with exactly these arguments. Tests give a fake one. */
export type SshProcessRunner = (
  argumentList: readonly string[],
  signal: AbortSignal | undefined,
  workspaceRoots: readonly string[],
) => Promise<SshProcessResult>;

export interface SshReadToolOptions {
  /** The folders a repository controls, read on every call. */
  readonly workspaceRoots: () => readonly string[];
  readonly homeDirectory?: string;
  readonly run?: SshProcessRunner;
}
