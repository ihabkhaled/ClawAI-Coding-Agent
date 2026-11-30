/** What a marketplace clone must add to git, and what to stop afterwards. */
export interface GitTransport {
  readonly arguments: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
  /** True once the pinning proxy refused git a host for being private. */
  readonly refusedPrivateAddress: () => boolean;
  readonly close: () => Promise<void>;
}
