/** A file a hook line names; `viaNode` allows the extension node would add itself. */
export interface HookFileReference {
  readonly path: string;
  readonly viaNode: boolean;
}

/** What one hook or tool setting names, as far as its text says. */
export interface HookReferences {
  /** Relative to the top of the work tree, not yet checked against the disk. */
  readonly files: readonly HookFileReference[];
  /** package.json script names it starts. */
  readonly scripts: readonly string[];
  readonly lintStaged: boolean;
  readonly lefthook: boolean;
}
