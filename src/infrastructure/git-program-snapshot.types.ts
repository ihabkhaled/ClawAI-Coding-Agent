/** Everything a git write could run that a command in the workspace can change. */
export interface GitProgramSnapshot {
  /** A file or config entry, named for a person, to the hash of its content. */
  readonly entries: Readonly<Record<string, string>>;
  /** Some hook git itself runs is present, here or in a submodule. */
  readonly hasHooks: boolean;
  /** Some remote is a folder on this computer, so its hooks run here. */
  readonly hasFolderRemote: boolean;
}
