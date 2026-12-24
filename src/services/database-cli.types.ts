export interface DatabaseCliCommand {
  readonly executable: string;
  readonly arguments: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
  /** Other names of the same client, tried in order when `executable` is not installed. */
  readonly fallbackExecutables?: readonly string[];
  readonly stdin?: string;
}
