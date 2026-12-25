/** The state of one walk over what the hooks name. */
export interface HookReferenceWalk {
  readonly top: string;
  readonly entries: Map<string, string>;
  /** package.json as parsed once; empty when there is none or it cannot be read. */
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly seenScripts: Set<string>;
  lintStaged: boolean;
  lefthook: boolean;
}
