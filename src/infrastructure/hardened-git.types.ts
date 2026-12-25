/** Throws when this call would run something a confined command may have planted. */
export type GitSpawnGate = (executable: string, args: readonly string[], folder: string) => void;

/** One repository's config as `git config --list` printed it: the folder asked about, and the text. */
export interface RepositoryConfigListing {
  readonly folder: string;
  readonly listing: string;
}
