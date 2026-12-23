export interface KeepAwakeCommand {
  readonly executable: string;
  readonly arguments: readonly string[];
  /** The helper ends when this process's end of its input closes. */
  readonly endsWithInput: boolean;
}

export interface KeepAwakeHandle {
  release(): void;
}
